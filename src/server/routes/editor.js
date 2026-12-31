import { Router } from 'express'
import { rotationOf } from '../lib/clip-edits.js'
import { exec, execFile, execFileSync, execSync } from 'child_process'
import { promisify } from 'util'
import { createHash } from 'crypto'
import { RENDER_QUALITIES, renderQualityOf } from '../lib/render-quality.js'
import { moveFile } from '../lib/move.js'
import { EXTRAS_DIR, extraKind, listExtras, probeMedia, resolveExtra } from '../lib/extras.js'
import { existsSync, writeFileSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, copyFileSync } from 'fs'
import path from 'path'
import multer from 'multer'
import { HDR_SATURATION, hasHdrTransfer } from '../lib/hdr-preview.js'
import { hlgLutPath } from '../lib/hlg-lut.js'
import { FULL_PICTURE, pictureWindow, zoomOf, zoomTag } from '../lib/clip-zoom.js'
import { projectPath, runRender, isRunning, orderedVideos } from '../lib/pipeline.js'
import { bakeCutout, readCutout } from '../lib/cutout.js'
import { normaliseBackground, normaliseShadow } from '../lib/text-presets.js'
import { clipEffects, clipFiltersMlt, clipFiltersCrop } from '../lib/clip-filters.js'
import { resolveGrade } from '../lib/grade.js'
import { withLayerGrade } from '../lib/layer-grade.js'
import {
  sourceCropOf,
  sourceCropPixels,
  sourceCropFilter,
  sourceCropTag,
  normalizeSourceCrop,
} from '../lib/source-crop.js'
import { ASPECTS, bandFor, cropFor, readAspect, outputFrameFor, outputBandFor } from '../lib/aspects.js'
import {
  readAve,
  updateAve,
  writeTimeline,
  timelineOf,
  editIdFromFilename,
  backgroundMusicOf,
} from '../lib/ave-project.js'
import { logger, since } from '../lib/log.js'

const log = logger('render')

// Falls back to the font the templates have always used, so an edit saved
// before fonts were selectable renders exactly as it did before.
const DEFAULT_FONT = 'Bowlby One'

// XML attribute values are quoted, and a family like "Foo & Bar" would break
// the document, so escape before interpolating.
const xmlText = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/**
 * The chosen font as fontconfig needs it: a family, and for a face from fonts/
 * the weight and slant that tell its file apart from its siblings (see
 * resolveFontName). melt matches on family + weight + style, so a bold face
 * reaches the render as "Britti Sans Trial" at weight 700, never as a family
 * named after the face.
 */
const faceFor = (font, fallback) => resolveFontName(font || fallback || DEFAULT_FONT)
const fontFor = (font, fallback) => xmlText(faceFor(font, fallback).family)
// melt's weight (100-1000): a family's Bold is a weight, not a family name, so
// without it fontconfig picks the Regular face. No weight leaves melt's default.
/**
 * An overlay's own colours as MLT 0xRRGGBBAA: `color` ("#ffd400") for the text,
 * `background` ("#000000", a 0-1 `backgroundOpacity`, or null for none) for the
 * box behind it. Unset keeps the house look: white on black at 35%.
 */
export function overlayColours(o = {}) {
  const hex = (c) => (typeof c === 'string' && /^#?[0-9a-f]{6}$/i.test(c) ? c.replace('#', '').toLowerCase() : null)
  const fg = hex(o.color) ?? 'ffffff'
  const alpha = Math.round(Math.min(1, Math.max(0, o.backgroundOpacity ?? 0.35)) * 255)
    .toString(16)
    .padStart(2, '0')
  const bg = o.background === null ? '00000000' : `${hex(o.background) ?? '000000'}${alpha}`
  return { fg: `0x${fg}ff`, bg: `0x${bg}` }
}

export const weightLines = (weight, fallback) => {
  const w = Math.round(Number(weight || fallback))
  return w >= 100 && w <= 1000 ? [`      <property name="weight">${w}</property>`] : []
}
import { resolveFontName } from '../lib/fonts.js'
import { buildSrt, parseSrt } from '../lib/srt.js'
import { groupCaptions } from '../lib/word-cuts.js'
import { clipSubtitleLines } from '../lib/subtitle-lines.js'
import { endBake, preparing, startBake } from '../lib/render-prep.js'
import { expandReferences } from '../lib/reference-layers.js'
import { clipPreZero } from '../lib/pre-zero.js'
import { draftUnsaved, footageOf, freshDraft } from '../lib/new-edit.js'
import { applyRenderRange } from '../lib/render-range.js'
import { atempoChain, clipLen, speedOf } from '../lib/clip-speed.js'

/**
 * Convert a clip layout (percentages of the project's video band) to MLT
 * composite geometry pixels. The band is the area the main clips render into;
 * overlay coordinates are relative to that band so the UI preview and the
 * rendered file agree for every project ratio.
 */
export function clipLayoutGeometry(layout, band) {
  const x = Math.round(band.left + (layout.x / 100) * band.width)
  const y = Math.round(band.top + (layout.y / 100) * band.height)
  const w = Math.round((layout.width / 100) * band.width)
  const h = Math.round((layout.height / 100) * band.height)
  return `${x} ${y} ${w} ${h}`
}

/** A clip's rotation in degrees, 0 when it has none. */
export function rotateOf(clip) {
  const r = Number(clip?.rotate)
  if (!Number.isFinite(r)) return 0
  // Wrapped into -180..180, the range the editor's slider works in.
  const wrapped = ((r % 360) + 360) % 360
  return wrapped > 180 ? wrapped - 360 : wrapped
}

/**
 * A clip's rotation as an MLT filter on its playlist entry.
 *
 * ffmpeg's `rotate` turns the picture about the centre of its own frame and
 * keeps the frame's size, filling the corners it opens up with black — exactly
 * what the editor's preview draws, because the clip's box is unchanged and only
 * what is inside it turns. The obvious alternative, qtblend's `rotation` on the
 * compositing transition, renders black on this build of MLT (Qt module), so
 * the rotation is done in the picture instead of in the composite. The Qt
 * module is avoided elsewhere here for the same reason (see mask_apply above).
 *
 * av.angle is radians.
 */
export function rotateFilterMlt(clip) {
  const deg = rotateOf(clip)
  if (!deg) return []
  return [
    `<!-- Clip rotation: ${deg}deg -->`,
    `<filter mlt_service="avfilter.rotate">`,
    `  <property name="av.angle">${((deg * Math.PI) / 180).toFixed(6)}</property>`,
    `  <property name="av.fillcolor">black</property>`,
    `</filter>`,
  ]
}

/**
 * Every rectangle a geometry names, keyframes included, as [x, y, w, h].
 * A value that is not a number is left out: the caller then treats the
 * geometry as ordinary and `composite` handles it as it always has.
 */
export function geometryRects(geometry) {
  return String(geometry)
    .split(';')
    .map((part) => (part.includes('=') ? part.slice(part.indexOf('=') + 1) : part))
    .map((rect) => rect.trim().split(/\s+/).slice(0, 4).map(Number))
    .filter((r) => r.length === 4 && r.every(Number.isFinite))
}

/** True when every rectangle in a geometry sits inside the output frame. */
export function geometryInsideFrame(geometry, frame) {
  return geometryRects(geometry).every(
    ([x, y, w, h]) => x >= 0 && y >= 0 && x + w <= frame.width && y + h <= frame.height,
  )
}

/**
 * The transition that draws one video track onto the one below it.
 *
 * `composite` for a rectangle that fits in the frame, which is what every
 * untransformed clip and every layer inside the picture is. A rectangle that
 * runs past an edge — a clip scaled past 100%, or moved half out of frame —
 * cannot be given to composite: it does not clip such a rectangle, it draws the
 * picture progressively smaller and from about 250% nothing at all, so a
 * zoomed-in clip rendered as an empty frame while the preview showed it fine.
 * `affine` places the same rectangle correctly, including negative origins, and
 * takes the same keyframed string (fifth value = opacity, so layer fades
 * survive). It is only used where composite would fail, so every edit that
 * renders today keeps rendering through exactly the same path.
 */
export function trackTransition({ aTrack, bTrack, inFrame, outFrame, geometry, frame, alpha = false }) {
  // `composite` drops a picture with its own transparency (a tracked object's
  // layer); `affine` keeps it.
  if (!alpha && geometryInsideFrame(geometry, frame)) {
    return [
      `    <transition mlt_service="composite" in="${inFrame}" out="${outFrame}" a_track="${aTrack}" b_track="${bTrack}">`,
      `      <property name="geometry">${geometry}</property>`,
      `    </transition>`,
      ``,
    ]
  }
  return [
    `    <!-- composite cannot draw a rectangle outside the frame, or see-through video; affine can. -->`,
    `    <transition mlt_service="affine" in="${inFrame}" out="${outFrame}" a_track="${aTrack}" b_track="${bTrack}">`,
    `      <property name="rect">${geometry}</property>`,
    `    </transition>`,
    ``,
  ]
}

/** A layer's fade, in seconds, from its transition filter; 0 for none. */
export function layerFade(clip) {
  const t = (clip.filters ?? []).find((f) => f?.type === 'transition' && (f.kind === 'fade' || f.kind === 'crossfade'))
  return t ? Math.max(0, Number(t.duration) || 0.3) : 0
}

/**
 * A layer's composite geometry, faded in over its first frames and out over its
 * last when it has a fade. Keyframes are on the tractor's frames; the fifth
 * value is the layer's opacity.
 */
export function layerGeometry(rect, { at, length }, fadeFrames) {
  // Never more than half the layer, so the fade out cannot start before the fade in ends.
  const fade = Math.min(fadeFrames, Math.floor((length - 1) / 2))
  if (fade < 1) return rect
  const end = at + length - 1
  return [`${at}=${rect} 0`, `${at + fade}=${rect} 1`, `${end - fade}=${rect} 1`, `${end}=${rect} 0`].join(';')
}

/**
 * A main-track clip's fade, as a brightness filter on the main playlist: in
 * from black over its first frames and out to black over its last. With one
 * picture on the main track at a time a crossfade dips through black too.
 * Keyframes are relative to the filter's own in point.
 */
export function mainFadeFilter({ at, length }, fadeFrames) {
  const fade = Math.min(fadeFrames, Math.floor((length - 1) / 2))
  if (fade < 1) return []
  const last = length - 1
  return [
    `    <filter mlt_service="brightness" in="${at}" out="${at + last}">`,
    `      <property name="level">0=0;${fade}=1;${last - fade}=1;${last}=0</property>`,
    `    </filter>`,
  ]
}

// --- Encoder ---------------------------------------------------------------

// Encoder settings per quality live in lib/render-quality.js, shared with the
// melt command line in lib/pipeline.js.
export { RENDER_QUALITIES, renderQualityOf }

/** The avformat consumer that writes output.mp4 at `quality`. */
export function consumerLines(quality) {
  return [
    '  <consumer mlt_service="avformat" target="output.mp4">',
    '    <property name="vcodec">libx264</property>',
    ...Object.entries(RENDER_QUALITIES[renderQualityOf(quality)]).map(
      ([k, v]) => `    <property name="${k}">${v}</property>`,
    ),
    '  </consumer>',
  ]
}

// --- Shape layers ---------------------------------------------------------
// A shape is a rectangle or ellipse over the picture for a stretch of the
// timeline. It can blur what is under it and/or fill it with a colour. melt has
// no region filter here (and no frei0r), so each shape is a mask chain:
// mask_start(shape <- a PNG whose alpha is the shape) -> blur / fill ->
// mask_apply. Two chains on one tractor black out everything outside the
// second mask, so each shape wraps the output in a tractor of its own.

/** Clamp and default a shape from the editor. Returns null for one with nothing to do. */
export function normalizeShape(s) {
  if (!s || typeof s !== 'object') return null
  const inTime = Number(s.inTime),
    outTime = Number(s.outTime)
  if (!Number.isFinite(inTime) || !Number.isFinite(outTime) || outTime <= inTime) return null
  const l = s.layout ?? {}
  const pct = (v, d) => (Number.isFinite(Number(v)) ? Math.min(100, Math.max(0, Number(v))) : d)
  const layout = { x: pct(l.x, 35), y: pct(l.y, 35), width: pct(l.width, 30), height: pct(l.height, 30) }
  if (layout.width <= 0 || layout.height <= 0) return null
  const blur = Math.min(100, Math.max(0, Number(s.blur) || 0))
  const color = /^#[0-9a-f]{6}$/i.test(s.color ?? '') ? s.color.toLowerCase() : null
  const opacity = Math.min(1, Math.max(0, Number(s.opacity ?? 1)))
  const fill = color && opacity > 0 ? { color, opacity } : null
  if (!blur && !fill) return null
  return {
    id: String(s.id ?? ''),
    inTime,
    outTime,
    shape: s.shape === 'ellipse' ? 'ellipse' : 'rect',
    layout,
    blur,
    fill,
  }
}

/** The shape's box on the output frame, in whole pixels. */
export function shapeBox(layout, band) {
  const [x, y, w, h] = clipLayoutGeometry(layout, band).split(' ').map(Number)
  return { x, y, w: Math.max(1, w), h: Math.max(1, h) }
}

/** ffmpeg arguments that draw the shape's mask: opaque inside, transparent outside. */
export function shapeMaskArgs(shape, box, frame, out) {
  const { x, y, w, h } = box
  const inside =
    shape === 'ellipse'
      ? `lte(pow((X-${x + w / 2})/${w / 2}\,2)+pow((Y-${y + h / 2})/${h / 2}\,2)\,1)`
      : `between(X\,${x}\,${x + w - 1})*between(Y\,${y}\,${y + h - 1})`
  return [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    `color=white:s=${frame.width}x${frame.height}:d=1,format=rgba,geq=r=255:g=255:b=255:a='if(${inside}\,255\,0)'`,
    '-frames:v',
    '1',
    out,
  ]
}

/**
 * Wrapper tractors for the shapes, outermost last. `innerId` is the tractor
 * they wrap; `topFilters` (text, subtitles) go on a final tractor over every
 * shape, so a blur never smears the captions. Returns { lines, topId }.
 */
export function buildShapeLayers({ shapes, band, frame, fps, tractorOut, innerId, maskFor, topFilters = [] }) {
  const lines = []
  let below = innerId
  shapes.forEach((s, i) => {
    const id = `shapelayer${i}`
    const inF = Math.max(0, Math.round(s.inTime * fps))
    const outF = Math.min(tractorOut, Math.round(s.outTime * fps) - 1)
    if (outF < inF) return
    // Blur strength is in px at 1080 lines, so it looks the same at any size.
    const sigma = Math.round(s.blur * (frame.height / 1080) * 100) / 100
    lines.push(
      `  <!-- Shape ${s.id}: ${s.shape}${s.blur ? `, blur ${s.blur}` : ''}${s.fill ? `, fill ${s.fill.color}@${s.fill.opacity}` : ''} -->`,
      `  <tractor id="${id}" in="0" out="${tractorOut}">`,
      `    <multitrack><track producer="${below}"/></multitrack>`,
      `    <filter mlt_service="mask_start" in="${inF}" out="${outF}">`,
      `      <property name="filter">shape</property>`,
      `      <property name="filter.resource">${maskFor(s)}</property>`,
      `      <property name="filter.use_mix">0</property>`,
      `      <property name="filter.audio_match">0</property>`,
      `    </filter>`,
    )
    if (s.blur) {
      lines.push(
        `    <filter mlt_service="avfilter.gblur" in="${inF}" out="${outF}">`,
        `      <property name="av.sigma">${sigma}</property>`,
        // Colour planes only (gbrap: g, b, r). Blurring alpha too would feather
        // the mask's hard edge, and the sharp picture would show through near it.
        `      <property name="av.planes">7</property>`,
        `    </filter>`,
      )
    }
    if (s.fill) {
      lines.push(
        `    <filter mlt_service="avfilter.drawbox" in="${inF}" out="${outF}">`,
        `      <property name="av.x">0</property>`,
        `      <property name="av.y">0</property>`,
        `      <property name="av.w">iw</property>`,
        `      <property name="av.h">ih</property>`,
        `      <property name="av.color">0x${s.fill.color.slice(1)}@${s.fill.opacity}</property>`,
        `      <property name="av.t">fill</property>`,
        `    </filter>`,
      )
    }
    lines.push(
      `    <filter mlt_service="mask_apply" in="${inF}" out="${outF}">`,
      // mask_apply composites with qtblend by default, which is in the Qt
      // module; a render with a font from fonts/ runs without it (see
      // lib/fonts.js), and with no transition the blurred copy replaced the
      // whole frame. affine is in the core plus module and blends by alpha.
      `      <property name="transition">affine</property>`,
      `    </filter>`,
      `  </tractor>`,
      ``,
    )
    below = id
  })
  lines.push(
    `  <tractor id="shapetop" in="0" out="${tractorOut}">`,
    `    <multitrack><track producer="${below}"/></multitrack>`,
    ...topFilters,
    `  </tractor>`,
    ``,
  )
  return { lines, topId: 'shapetop' }
}

/** A main-track clip's layout when it has none: the whole band. */
const FULL_LAYOUT = { x: 0, y: 0, width: 100, height: 100 }

/** A sensible default layout for a track > 0 clip when none is provided. */
export function defaultClipLayout(track) {
  if (track === 1) return { x: 50, y: 0, width: 50, height: 100 }
  if (track === 2) return { x: 0, y: 0, width: 50, height: 100 }
  return { x: 25, y: 25, width: 50, height: 50 }
}

/**
 * Where a clip lands on the timeline, in frames. Both ends come from the
 * editor's seconds, each rounded once, so a clip ends on the frame the next
 * one starts on. Rounding each clip's length on its own instead drifted a frame
 * every few cuts, and left a one-frame hole between layers that should touch,
 * where the track below flashed through. A clip that runs past the end of its
 * source holds the last frame (`hold` frames of it) rather than dropping out.
 */
export function clipFrames({ start, end, inTime, fps, srcFrames = Infinity }) {
  const at = Math.round(start * fps)
  const length = Math.max(0, Math.round(end * fps) - at)
  const inFrame = Math.max(0, Math.min(Math.round(inTime * fps), srcFrames - 1))
  const play = Math.max(0, Math.min(length, srcFrames - inFrame))
  return { at, length, in: inFrame, out: inFrame + play - 1, hold: length - play, last: srcFrames - 1 }
}

/**
 * Playlist entries for a placed clip: its source frames, then a still of the
 * source's last frame for whatever the source is too short to cover.
 * `holdIdOf(producerId, frame, length)` names the still's producer.
 */
export function clipEntryLines(producerId, f, filterLines, holdIdOf) {
  const entry = (pid, a, b) =>
    filterLines.length
      ? [`    <entry producer="${pid}" in="${a}" out="${b}">`, ...filterLines.map((l) => `      ${l}`), `    </entry>`]
      : [`    <entry producer="${pid}" in="${a}" out="${b}"/>`]
  return [
    ...(f.out >= f.in ? entry(producerId, f.in, f.out) : []),
    ...(f.hold > 0 ? entry(holdIdOf(producerId, f.last, f.hold), 0, f.hold - 1) : []),
  ]
}

/**
 * Build a playlist for a single overlay clip, with a leading blank so it sits at
 * its assembledInTime on the main timeline. Exported for testing.
 */
export function buildOverlayClipPlaylist({
  playlistId,
  clip,
  sourcesMeta,
  refFps,
  producerIdOf,
  clipFiltersMlt,
  holdIdOf = () => {
    throw new Error('no hold producer')
  },
}) {
  const lines = [`  <playlist id="${playlistId}">`]
  const start = clip.assembledInTime ?? 0
  const end = clip.assembledOutTime ?? start + clipLen(clip)
  const meta = sourcesMeta[clip.source]
  const f = clipFrames({ start, end, inTime: clip.inTime, fps: refFps, srcFrames: meta.frames })
  if (f.at > 0) lines.push(`    <blank length="${f.at}"/>`)
  // A LUT already baked into the clip's source (max quality) is not applied again.
  const entryFilters = (clip.filters ?? []).filter(
    (x) => x?.type !== 'crop' && !(x?.type === 'lut' && clip.__bakedLuts?.length),
  )
  lines.push(
    ...clipEntryLines(
      producerIdOf(clip),
      f,
      [...clipFiltersMlt(entryFilters, meta), ...rotateFilterMlt(clip)],
      holdIdOf,
    ),
  )
  lines.push(`  </playlist>`, ``)
  return { lines, end, frames: f }
}

const router = Router({ mergeParams: true })
const upload = multer({ dest: path.join(process.cwd(), '.uploads') })

// The output canvas is always vertical 9:16; the clips sit in a band of the
// project's chosen ratio (see lib/aspects.js).

// Subtitle placement, as saved by the editor. `top` and `margin` are
// percentages of the frame so they survive a change of output resolution.
const SUBTITLE_POS_DEFAULT = { top: 67, margin: 0, halign: 'centre', size: 96 }
// Matches the overlay's previous fixed geometry (y=1300 of 3840, size 60).
const TEXT_POS_DEFAULT = { top: 34, margin: 0, halign: 'centre', size: 60 }
const HALIGNS = ['left', 'centre', 'right']

/** Clamp a client-supplied placement against a default. */
function framePos(p, def) {
  p = p ?? {}
  const num = (v, fallback, lo, hi) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback
  return {
    // Cap `top` short of the bottom edge so the box always has height to draw into.
    top: num(p.top, def.top, 0, 95),
    margin: num(p.margin, def.margin, 0, 40),
    size: Math.round(num(p.size, def.size, 24, 240)),
    halign: HALIGNS.includes(p.halign) ? p.halign : def.halign,
  }
}

/**
 * Placement as an MLT geometry box whose top edge sits at `top` and which runs
 * down to the clip band's bottom edge. MLT pins the text to the top of that box
 * (valign=top below), so clamping `top` into the band is what keeps every
 * overlay inside the picture — the black area above and below the band is
 * padding around the 4:3 (or whatever the project's) picture, not canvas.
 */
// Text may sit anywhere on the frame, so a letterboxed reel (16:9 or 4:3 in
// 9:16) can put its hook in the bar above the picture and its captions in the
// bar below. Where the picture fills the frame, frame and band are the same.
export function geometryFor(pos, _band, frame) {
  const left = Math.round((pos.margin / 100) * frame.width)
  // Leave room for one line, so the block can't hang off the frame's bottom.
  const maxTop = Math.max(0, frame.height - Math.round(textPx(pos.size, frame) * 1.5))
  const wanted = Math.round((pos.top / 100) * frame.height)
  const top = Math.min(maxTop, Math.max(0, wanted))
  return `${left}/${top}:${frame.width - left * 2}x${frame.height - top}:100`
}

/**
 * Text sizes are pixels at 1080 lines: the editor's preview frame is 1080 on
 * its short side for every ratio, the output frame 2160. Scaled here, or text
 * renders at half the size the preview shows.
 */
export function textPx(px, frame) {
  return Math.round(px * (Math.min(frame.width, frame.height) / 1080))
}

// melt draws no text shadow: dynamictext and subtitle have an outline and a
// background box, and this build has no drawtext or libass (backlog 5.x). So a
// shadow is the same text drawn first in the shadow colour, four times, each a
// step further along the offset and fainter, the face last. Shifting the box
// moves centred text too (checked); each copy has no box and no outline. The
// weights are the soft 4 px recipe verified in Britti Sans Bold, scaled by
// opacity (0.55 gives 0x8c at the nearest copy, 0x30 at the furthest).
const SHADOW_WEIGHTS = [1, 0.757, 0.529, 0.343]

/** `x/y:WxH:100` moved by (dx, dy) pixels. */
function shiftGeometry(geometry, dx, dy) {
  const m = /^(-?\d+)\/(-?\d+):(.*)$/.exec(geometry)
  return m ? `${Number(m[1]) + dx}/${Number(m[2]) + dy}:${m[3]}` : geometry
}

/**
 * The shadow copies of one text filter, drawn before it. `lines(geometry,
 * fg)` builds the filter with that geometry and face colour and no box or
 * outline. `shadow` is normaliseShadow's {dx, dy, opacity, color} or null.
 */
export function shadowFilters(shadow, geometry, frame, lines) {
  if (!shadow) return []
  const out = []
  for (let k = SHADOW_WEIGHTS.length; k >= 1; k--) {
    const dx = Math.round(textPx((shadow.dx * k) / SHADOW_WEIGHTS.length, frame))
    const dy = Math.round(textPx((shadow.dy * k) / SHADOW_WEIGHTS.length, frame))
    const alpha = Math.round(255 * shadow.opacity * SHADOW_WEIGHTS[k - 1])
    if (alpha <= 0) continue
    out.push(...lines(shiftGeometry(geometry, dx, dy), `0x${shadow.color}${alpha.toString(16).padStart(2, '0')}`))
  }
  return out
}

function subtitlePos(state) {
  return framePos(state?.subtitlePos, SUBTITLE_POS_DEFAULT)
}

// The working timeline lives in ave.json now (see lib/ave-project.js): the
// editor routes read and write it through these two helpers.
function readEditor(name) {
  return timelineOf(readAve(name))
}

function getFpsRaw(videoPath) {
  const raw = execSync(
    `ffprobe -v error -select_streams v:0 -show_entries stream=r_frame_rate -of csv=p=0 "${videoPath}"`,
    { encoding: 'utf-8' },
  )
    .trim()
    .split(/[\n,]/)[0]
  const [num, den] = raw.split('/').map(Number)
  return { num, den, fps: num / den }
}

function getSizeRaw(videoPath) {
  // ffprobe prints width and height on one comma-separated line ("3840,2160"),
  // so split on the newline only — splitting on the comma too would take the
  // width and drop the height, which silently disabled every crop.
  const raw = execSync(
    `ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "${videoPath}"`,
    { encoding: 'utf-8' },
  )
    .trim()
    .split(/\n/)[0]
    .trim()
  const [width, height] = raw.split(',').map(Number)
  // The size as displayed, not as coded: a file carrying a 90/270 degree
  // rotation (phone footage, or an excerpt turned by syncRotation) is decoded
  // upright by ffmpeg's autorotate in every bake, so the crop box must be
  // measured on that upright picture. Measured on the coded size, a portrait
  // 2016x2688 frame was cropped as if 2688x2016 and the left of it was lost,
  // while the browser preview (which honours the rotation) showed it whole.
  const turned = rotationOf(videoPath) % 180 !== 0
  return turned ? { width: height, height: width } : { width, height }
}

function getColorRaw(videoPath) {
  const color = execSync(
    `ffprobe -v error -select_streams v:0 -show_entries stream=color_primaries,color_transfer -of csv=p=0 "${videoPath}"`,
    { encoding: 'utf-8' },
  )
    .trim()
    .split(/\n/)[0]
    .trim()
  // ffprobe prints these as "transfer,primaries" (e.g. "arib-std-b67,bt2020").
  // Only an explicit transfer is safe to convert: treating unknown Samsung Log
  // as HLG applies the wrong curve before its SamsungLog_to_Rec709 LUT.
  return { color, isHdr: hasHdrTransfer(color) }
}

// The HDR correction lives in lib/hdr-preview.js, because the editor preview
// serves the same chain as one cube and the two must not drift apart.
export { hasHdrTransfer }

// Mixed-rate projects: melt plays a producer's frames 1:1 in the timeline's
// timebase, so a 24fps source inside a 50fps edit runs fast and leaves a frozen
// tail. Retime the odd sources once to the timeline's rate — cropping to the
// band and scaling to its size in the same pass, so the cached file is small and
// downstream only ever deals with one rate and one geometry. Keyed on the target
// rate and band, so changing either invalidates it.
/**
 * The pixel size a "native" retime of this source produces: scaled to fit inside
 * the band's box with its own aspect preserved (ffmpeg's
 * force_original_aspect_ratio=decrease). A producer crop after a retime is
 * measured against these pixels, not the original file's.
 */
function retimedDims(meta, band) {
  if (!meta.width || !meta.height) return { width: band.width, height: band.height }
  const scale = Math.min(band.width / meta.width, band.height / meta.height)
  return {
    width: Math.max(2, Math.round(meta.width * scale)),
    height: Math.max(2, Math.round(meta.height * scale)),
  }
}

/**
 * Bump when `framingFilter`'s output changes. The baked-file cache is keyed on
 * this alongside the ratio and band, because those do not change when the filter
 * chain does — without it, a change to the chain would keep serving bakes made
 * by the previous one.
 */
const FRAMING_VERSION = 5

// The ffmpeg bakes melt plays in place of a source (framed, cover, retimed,
// graded) are an intermediate: the final encode compresses them again. Max
// keeps them near-lossless so that encode is the only real loss; standard
// stays fast. Each quality has its own cache name.
const BAKE_X264 = { standard: '-preset veryfast -crf 18', max: '-preset slow -crf 10' }
const BAKE_AUDIO = { standard: '-c:a aac -b:a 192k', max: '-c:a aac -b:a 320k' }
const bakeArgs = (quality) =>
  `${BAKE_AUDIO[quality] ?? BAKE_AUDIO.standard} -c:v libx264 ${BAKE_X264[quality] ?? BAKE_X264.standard}`
const bakeTag = (quality) => (quality === 'max' ? '_qmax' : '')

/**
 * Run one bake. Async on purpose: a bake is a full x264 re-encode of a source,
 * seconds to minutes per clip, and run with execSync it froze the event loop, so
 * every other API call hung until the render had started (backlog 8.8).
 */
const execAsync = promisify(exec)
// Projects whose render was asked for in the background (ready reels): their
// bakes run niced, like the melt that follows, so user work stays quick.
const backgroundRenders = new Set()
async function bake(kind, projDir, src, cmd, out) {
  const project = path.basename(projDir)
  // ffmpeg writes to a hidden .part file, renamed into place only when it
  // finishes. Written straight to `out`, a bake cut short by a server restart
  // (node --watch, a crash) was closed cleanly by ffmpeg on SIGTERM: a valid
  // but short file that the cache then served to every later render, whose cuts
  // past its end came out black (a 258 s bake of a 1021 s ride).
  const part = path.join(path.dirname(out), `.part-${process.pid}-${path.basename(out)}`)
  if (!cmd.includes(`"${out}"`)) throw new Error(`bake command for ${src} does not write to its output`)
  cmd = cmd.replace(`"${out}"`, `"${part}"`)
  if (backgroundRenders.has(project)) cmd = `nice -n 15 ${cmd}`
  const file = path.relative(projDir, out)
  const t0 = performance.now()
  log.info({ project, kind, source: src, out: file }, `${project}: baking ${kind} ${src}`)
  startBake(project, { kind, source: src, part })
  try {
    await execAsync(cmd, { maxBuffer: 16 * 1024 * 1024 })
    renameSync(part, out)
  } catch (e) {
    // A half-written bake would pass the cache check next time and be served
    // as a broken file, so a failure leaves nothing behind.
    rmSync(part, { force: true })
    const stderr = (e.stderr || e.message || '').toString().trim().slice(-2000)
    log.error(
      { project, kind, source: src, ms: since(t0), cmd, stderr: stderr.slice(-500) },
      `${project}: ${kind} bake of ${src} failed after ${since(t0)}ms`,
    )
    throw new Error(`bake failed: ${stderr}`)
  } finally {
    endBake(project)
  }
  log.info(
    { project, kind, source: src, out: file, ms: since(t0) },
    `${project}: baked ${kind} ${src} in ${since(t0)}ms`,
  )
}

const execFileAsync = promisify(execFile)
async function durationOf(file) {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'csv=p=0',
    file,
  ])
  return Number(stdout.trim())
}

/**
 * Whether the bake at `out` can be served for `input`: on disk, newer than its
 * source, and as long as it. Every bake keeps its source's running time, so a
 * shorter one was cut off (made before bakes went through a .part file) and is
 * rebuilt instead of served.
 */
async function freshBake(kind, projDir, src, out, input) {
  try {
    if (!existsSync(out) || statSync(out).mtimeMs < statSync(input).mtimeMs) return false
    const [have, want] = await Promise.all([durationOf(out), durationOf(input)])
    if (Number.isFinite(have) && Number.isFinite(want) && want - have > Math.max(1, want * 0.005)) {
      const project = path.basename(projDir)
      log.warn(
        { project, kind, source: src, out: path.relative(projDir, out), have, want },
        `${project}: ${kind} bake of ${src} is cut short (${have.toFixed(1)}s of ${want.toFixed(1)}s), rebaking`,
      )
      rmSync(out, { force: true })
      return false
    }
    return true
  } catch {
    return false
  }
}

/** A bake already on disk and newer than its source, served as is. */
function cachedBake(kind, projDir, src, out) {
  const project = path.basename(projDir)
  log.info(
    { project, kind, source: src, out: path.relative(projDir, out), cached: true },
    `${project}: ${kind} ${src} cached`,
  )
  return path.relative(projDir, out)
}

/**
 * Clip LUTs applied inside a bake, before the picture drops to 8-bit, so a
 * 10-bit log source is graded at full precision (a LUT stretched over 8-bit log
 * bands). The filter chain and a short tag for the cache name.
 */
const lutChain = (luts = []) => luts.map((p) => `lut3d=file='${p.replace(/'/g, "\\'")}':interp=tetrahedral,`).join('')
const lutTag = (luts = []) =>
  luts.length ? `_lut${createHash('sha1').update(luts.join('|')).digest('hex').slice(0, 8)}` : ''

/**
 * A source graded by its clip LUTs alone, for a max-quality clip that would
 * otherwise play its source straight. Same size and timing; the grade is the
 * only change. Cached in .ave/graded.
 */
async function gradedSource(projDir, input, src, luts, quality) {
  const cacheDir = path.join(projDir, '.ave', 'graded')
  const out = path.join(cacheDir, `${bakeTag(quality)}${lutTag(luts)}__${src}`)
  const inputPath = path.join(projDir, input)
  if (await freshBake('graded', projDir, src, out, inputPath)) return cachedBake('graded', projDir, src, out)
  mkdirSync(cacheDir, { recursive: true })
  const vf = lutChain(luts).replace(/,$/, '')
  await bake(
    'graded',
    projDir,
    src,
    `ffmpeg -y -v error -i "${inputPath}" -filter:v "${vf}" ${bakeArgs(quality)} -pix_fmt yuv420p "${out}"`,
    out,
  )
  return path.relative(projDir, out)
}

/**
 * The crop box that puts a source at a target ratio, in the source's own
 * pixels: the largest box of that ratio the picture holds, which framingFilter
 * then scales into the band. The UI's preview (object-cover in a box of the
 * ratio, and LutCanvas) shows the same box, so the two cannot drift.
 *
 * The box spans the source's width, grown vertically to the ratio. When the
 * ratio is taller than the footage (9:16 out of 16:9), the source's height runs
 * out first and both sides shrink together, keeping the shape.
 *
 * It used to be the band's width in source pixels, which is the same thing only
 * while the band is as wide as the footage. A band narrower than the source
 * (16:9 or 4:3 in 9:16 is 2160 wide; a 4K ride is 3840) cut the middle 2160px
 * out and zoomed it in, so the render was cropped where the preview was not.
 * `band` is kept for callers; the box does not depend on it.
 */
export function cropBox(width, height, ratioOf, band, offset = { x: 0, y: 0 }) {
  const even = (n) => Math.max(2, n % 2 ? n - 1 : n)
  const wantW = width
  const wantH = wantW / ratioOf
  const shrink = Math.min(1, height / wantH)
  const w = Math.min(even(Math.round(wantW * shrink)), even(width))
  const h = Math.min(even(Math.round(wantH * shrink)), even(height))
  // The box is centred by default and the offsets slide it over the slack the
  // crop leaves: -1 is flush to the left/top edge, +1 flush to the right/bottom,
  // 0 the centre. Nothing can leave the picture, so an offset on an axis with no
  // slack does nothing.
  const slide = (full, box, o) => {
    const slack = Math.max(0, full - box)
    const mid = slack / 2
    return Math.max(0, Math.min(slack, Math.round(mid + clampOffset(o) * mid)))
  }
  return {
    width: w,
    height: h,
    x: slide(width, w, offset?.x),
    y: slide(height, h, offset?.y),
  }
}

/** A crop offset, clamped to the -1..1 the crop box understands. */
export const clampOffset = (v) => Math.max(-1, Math.min(1, Number(v) || 0))

/** The crop offsets a clip's crop filter asks for. Centred when it has none. */
export function cropOffsetOf(clip) {
  const crop = clipFiltersCrop(clip?.filters)
  return { x: clampOffset(crop?.offsetX), y: clampOffset(crop?.offsetY) }
}

/** The free crop rectangle a clip's crop filter asks for (fractions of the picture), or null. */
export function cropRectOf(clip) {
  return normalizeSourceCrop(clipFiltersCrop(clip?.filters)?.rect)
}

/**
 * The ffmpeg chain for a free crop: cut the rectangle out of the (already
 * source-cropped) picture, then fit it into the band as a ratio crop does, so a
 * box of any shape ends up centred and unstretched. `width`/`height` are the
 * picture's pixels. Returns null when the rectangle leaves nothing to keep.
 */
export function freeCropFilter(width, height, rect, band) {
  const px = sourceCropPixels(rect, width, height)
  if (!px) return null
  return {
    px,
    filter: sourceCropFilter(px) + framingFilter(px.width, px.height, px.width / px.height, false, band),
  }
}

/** A short, stable tag for a crop offset, for the bake cache's file name. */
const offsetTag = (offset) =>
  offset && (clampOffset(offset.x) || clampOffset(offset.y))
    ? `_o${clampOffset(offset.x).toFixed(3)}x${clampOffset(offset.y).toFixed(3)}`
    : ''

/**
 * The ffmpeg filter chain that renders a frame at a target ratio inside the band.
 *
 * This used to be MLT avfilter.crop + avfilter.pad lines on the producer. That
 * approach is not portable: melt renegotiates the frame between the filters, and
 * on a 10-bit BT.2020 source the cropped frame is refitted to the profile and
 * squashed, so a 1:1 crop landed ~58% of the band's width instead of filling it
 * (avfilter.pad then refused the frame outright: "Padded dimensions cannot be
 * smaller than input dimensions"). ffmpeg's crop/scale is exact for every pixel
 * format, so the framing is baked into a file once and the producer plays it
 * straight, with the tractor's affine drawing it 1:1.
 *
 * The picture fills the band's **width**: it spans edge to edge and is centred
 * vertically, trimming top and bottom when the ratio is taller than the source
 * can cover. `scale` then `pad` letterboxes whatever height that leaves.
 */
export function framingFilter(width, height, ratioOf, stretch, band, offset = { x: 0, y: 0 }) {
  if (stretch) {
    // Distort into the clip's ratio, then centre that picture in the band.
    // Scaling straight to the band would ignore a per-clip ratio override.
    let width = band.width
    let height = Math.round(width / ratioOf)
    if (height > band.height) {
      height = band.height
      width = Math.round(height * ratioOf)
    }
    return `scale=${width}:${height},pad=${band.width}:${band.height}:(ow-iw)/2:(oh-ih)/2:black`
  }
  const box = cropBox(width, height, ratioOf, band, offset)
  return (
    `crop=${box.width}:${box.height}:${box.x}:${box.y},` +
    `scale=${band.width}:${band.height}:force_original_aspect_ratio=decrease,` +
    `pad=${band.width}:${band.height}:(ow-iw)/2:(oh-ih)/2:black`
  )
}

/**
 * A source with one clip's crop + band framing baked in by ffmpeg, so the
 * producer needs no framing filter at all. Cached in .ave/framed, keyed on the
 * source, the target ratio, the stretch flag and the band, so two clips that
 * want different framings get different files and neither is rebuilt twice.
 *
 * `input` is the file to frame — the retimed copy when the source runs at a
 * different rate from the timeline, so the bake inherits the right fps, and the
 * original otherwise. Its own pixel size is what the crop box is measured in.
 * `sourceCrop` (pixels) is the source's own crop, applied first, with the
 * cropped size as width/height. It always names the cached file, but when
 * `cropDone` (the input is a retime, which applied it already) it is not
 * applied again. Naming it either way keeps a bake from one crop from being
 * served for another.
 */
async function framedSource(
  projDir,
  input,
  src,
  width,
  height,
  ratio,
  stretch,
  band,
  sourceCrop = null,
  cropDone = false,
  { quality = 'standard', luts = [], offset = null, rect = null } = {},
) {
  const ratioOf = ASPECTS[ratio]?.ratio
  if (!rect && !ratioOf) return null
  if (!width || !height) return null
  // A free crop replaces the ratio: the rectangle is the frame, whatever its shape.
  const free = rect ? freeCropFilter(width, height, rect, band) : null
  if (rect && !free) return null
  const shape = free ? `free${sourceCropTag(free.px)}` : `${ratio.replace(/:/g, '-')}${stretch ? '-stretch' : ''}`
  const cacheDir = path.join(projDir, '.ave', 'framed')
  // The cache key carries a chain version: the numbers alone do not identify the
  // file, since changing the filter chain changes the picture without changing
  // the ratio, the band or the source. Bump it whenever framingFilter's output
  // changes, or stale bakes are served for footage that is already on disk.
  const out = path.join(
    cacheDir,
    `v${FRAMING_VERSION}_${shape}${offsetTag(offset)}_${band.width}x${band.height}${sourceCropTag(sourceCrop)}${bakeTag(quality)}${lutTag(luts)}__${src}`,
  )
  const inputPath = path.join(projDir, input)
  if (await freshBake('framed', projDir, src, out, inputPath)) return cachedBake('framed', projDir, src, out)
  mkdirSync(cacheDir, { recursive: true })
  // The bake is an intermediate on the way to an 8-bit H.264 render, so it is
  // always encoded yuv420p. Copying a 10-bit source's pixel format through
  // (yuv420p10le) makes the veryfast x264 profile refuse the file outright, and
  // nothing downstream can carry the extra depth past that render anyway.
  const vf = free
    ? sourceCropFilter(cropDone ? null : sourceCrop) + lutChain(luts) + free.filter
    : sourceCropFilter(cropDone ? null : sourceCrop) +
      lutChain(luts) +
      framingFilter(width, height, ratioOf, stretch, band, offset ?? { x: 0, y: 0 })
  await bake(
    'framed',
    projDir,
    src,
    `ffmpeg -y -v error -i "${inputPath}" -filter:v "${vf}" ${bakeArgs(quality)} -pix_fmt yuv420p "${out}"`,
    out,
  )
  return path.relative(projDir, out)
}

/**
 * The pixel box a layer is drawn into on the output frame, even-sized for x264.
 * Exported for testing.
 */
export function layerBox(layout, band) {
  const even = (n) => Math.max(2, Math.round(n / 2) * 2)
  return { width: even((layout.width / 100) * band.width), height: even((layout.height / 100) * band.height) }
}

/**
 * The part of a layer's picture its crop keeps, as fractions of that picture (the
 * picture after the source's own crop): the free rectangle itself, or the biggest
 * box of the preset ratio slid by the crop's offsets (the same box the editor's
 * maxBox draws, so the preview and the render keep the same part). Null for no
 * crop, a stretch (which keeps all of the picture) or a ratio nothing knows.
 * Everything stays in fractions: pixels only appear when ffmpeg cuts the file.
 */
export function layerCropRegion(clip, picW, picH) {
  const crop = clipFiltersCrop(clip?.filters)
  if (!crop || crop.stretch === true) return null
  const rect = cropRectOf(clip)
  if (rect) return rect
  const ratio = ASPECTS[crop.aspectRatio]?.ratio
  if (!ratio || !(picW > 0) || !(picH > 0)) return null
  const wantH = picW / ratio
  const shrink = Math.min(1, picH / wantH)
  const width = shrink
  const height = Math.min(1, (wantH * shrink) / picH)
  const slideX = (1 - width) / 2,
    slideY = (1 - height) / 2
  const off = cropOffsetOf(clip)
  return { x: slideX + off.x * slideX, y: slideY + off.y * slideY, width, height }
}

/**
 * The part of a layer's picture that shows in its box: what its crop keeps, and the
 * zoom's window in that. Null when it is the whole picture.
 */
export function layerRegion(clip, picW, picH, box) {
  const kept = layerCropRegion(clip, picW, picH)
  const zoom = zoomOf(clip)
  if (!zoom || !(picW > 0) || !(picH > 0)) return kept
  const stretch = clipFiltersCrop(clip.filters)?.stretch === true
  return pictureWindow(kept ?? FULL_PICTURE, picW / picH, stretch ? null : box.width / box.height, zoom)
}

/**
 * How a main-track clip's zoom, or its crop in an edit with a content container of
 * its own, frames it: `region` is the part of the picture that shows, and `fill`
 * says it covers the whole band. The container never changes shape, so in one a crop
 * of any shape still fills it. Null when neither applies and the ratio framing
 * (framingFilter, freeCropFilter) is all there is to do. Without a container of its
 * own a crop keeps its shape, with bars, and the zoom stays inside that shape.
 */
export function mainFraming(clip, aspect, picW, picH) {
  const zoom = zoomOf(clip)
  const crop = clipFiltersCrop(clip?.filters)
  const container = Boolean(ASPECTS[aspect]?.frame)
  const stretch = crop?.stretch === true
  if (!zoom && !(container && crop)) return null
  // A stretched picture with bars has no window to zoom.
  if (stretch && !container) return null
  if (!(picW > 0) || !(picH > 0)) return null
  const fill = container || !crop
  const ratio = fill && !stretch ? ASPECTS[aspect].ratio : null
  return {
    region: pictureWindow(layerCropRegion(clip, picW, picH) ?? FULL_PICTURE, picW / picH, ratio, zoom),
    fill,
    stretch,
  }
}

/** A short, stable cache-name fragment for a layer's crop (the numbers it is made from, not pixels). */
export function layerCropTag(clip) {
  const crop = clipFiltersCrop(clip?.filters)
  if (!crop) return ''
  if (crop.stretch === true) return `_stretch${String(crop.aspectRatio).replace(/:/g, '-')}`
  const rect = cropRectOf(clip)
  if (rect) return `_rect${rect.x},${rect.y},${rect.width},${rect.height}`
  const off = cropOffsetOf(clip)
  return `_${String(crop.aspectRatio).replace(/:/g, '-')}o${off.x.toFixed(3)}x${off.y.toFixed(3)}`
}

/**
 * The ffmpeg chain that fills a layer's box from its picture: cut the kept
 * region (fractions of the picture, so the same numbers hold at any size), then
 * scale it to cover the box. A stretch distorts what is kept into the box.
 */
export function coverFilter(box, region = null, stretch = false) {
  const cut = region
    ? `crop=floor(iw*${region.width}/2)*2:floor(ih*${region.height}/2)*2:floor(iw*${region.x}/2)*2:floor(ih*${region.y}/2)*2,`
    : ''
  if (stretch) return `${cut}scale=${box.width}:${box.height},setsar=1`
  return `${cut}scale=${box.width}:${box.height}:force_original_aspect_ratio=increase,crop=${box.width}:${box.height},setsar=1`
}

/**
 * A layer source scaled and centre-cropped to exactly fill its box, as the
 * preview draws a layer (object-cover). Framing layers at a fixed 16:9 drew a
 * 16:9 picture at the top of any other box shape, with the track below showing
 * under it. Composited at the box's own size, it lands 1:1. Cached in
 * .ave/framed by box size.
 */
async function coverSource(
  projDir,
  input,
  src,
  box,
  sourceCrop = null,
  cropDone = false,
  { quality = 'standard', luts = [], region = null, stretch = false, cropTag = '', alpha = false } = {},
) {
  const cacheDir = path.join(projDir, '.ave', 'framed')
  const out = path.join(
    cacheDir,
    `cover_${box.width}x${box.height}${cropTag}${sourceCropTag(sourceCrop)}${bakeTag(quality)}${lutTag(luts)}__${src}`,
  )
  const inputPath = path.join(projDir, input)
  if (await freshBake('cover', projDir, src, out, inputPath)) return cachedBake('cover', projDir, src, out)
  mkdirSync(cacheDir, { recursive: true })
  const vf = `${sourceCropFilter(cropDone ? null : sourceCrop)}${lutChain(luts)}${coverFilter(box, region, stretch)}`
  // A see-through source has to stay one: H.264 has no transparency.
  const codec = alpha ? '-c:v ffv1 -level 3 -pix_fmt yuva420p -f matroska' : `${bakeArgs(quality)} -pix_fmt yuv420p`
  await bake('cover', projDir, src, `ffmpeg -y -v error -i "${inputPath}" -filter:v "${vf}" ${codec} "${out}"`, out)
  return path.relative(projDir, out)
}

async function retimeSource(projDir, publicDir, src, meta, refNum, refDen, crop, band, quality = 'standard') {
  const cacheDir = path.join(projDir, '.ave', 'retimed')
  // The crop is part of the cache identity: a cropped and an uncropped retime of
  // the same source are different files and must not share a name.
  const shape = crop ? `crop${crop.width}x${crop.height}` : 'native'
  // "_a": these keep their audio; older cached retimes were made without it.
  const out = path.join(
    cacheDir,
    `${refNum}-${refDen}_${shape}_${band.width}x${band.height}${sourceCropTag(meta.sourceCrop)}_a${bakeTag(quality)}__${src}`,
  )
  const srcPath = path.join(publicDir, src)
  if (await freshBake('retime', projDir, src, out, srcPath)) return cachedBake('retime', projDir, src, out)
  mkdirSync(cacheDir, { recursive: true })
  const pixFmt =
    execSync(`ffprobe -v error -select_streams v:0 -show_entries stream=pix_fmt -of csv=p=0 "${srcPath}"`, {
      encoding: 'utf-8',
    })
      .trim()
      .split(/[\n,]/)[0]
      .trim() || 'yuv420p'
  // fps first (so frame timing is right), then centre-crop to the band's ratio
  // if the source is a different shape, then scale to the band's size.
  //
  // The crop is baked in only when the caller says no clip will re-frame this
  // source. A source whose clips carry their own crop filters is retimed at its
  // own aspect (scaled to fit the band) so the per-ratio producer crop still has
  // the pixels to work with — see callers.
  // The source's own crop comes straight after the retime, so everything below
  // (and every bake made from this file) sees the cropped picture; meta's
  // width/height are already the cropped size.
  let vf = `fps=${refNum}/${refDen}`
  if (meta.sourceCrop) vf += `,${sourceCropFilter(meta.sourceCrop).slice(0, -1)}`
  if (crop && meta.width && meta.height) {
    const x = Math.round((meta.width - crop.width) / 2)
    const y = Math.round((meta.height - crop.height) / 2)
    vf += `,crop=${crop.width}:${crop.height}:${x}:${y},scale=${band.width}:${band.height}`
  } else {
    // Preserve the source's own shape; fit inside the band's box.
    vf += `,scale=${band.width}:${band.height}:force_original_aspect_ratio=decrease`
  }
  // Keep the sound: the render plays this file in place of the source, audio and all.
  await bake(
    'retime',
    projDir,
    src,
    `ffmpeg -y -v error -i "${srcPath}" -filter:v "${vf}" ${bakeArgs(quality)} -pix_fmt ${pixFmt} "${out}"`,
    out,
  )
  return path.relative(projDir, out)
}

/**
 * Clips that play faster or slower become ordinary clips of a file that already
 * does: just the clip's stretch of its source, retimed to the edit's frame rate,
 * picture and sound (pitch kept). Everything after this sees a normal source.
 * The clip as edited stays on `__asEdited`, for its subtitles.
 */
async function bakeSpeeds(state, sourcesMeta, projDir, publicDir, quality) {
  const rateClip = state.clips.find((c) => (c.track ?? 0) === 0) ?? state.clips[0]
  const { num, den, fps } = sourcesMeta[rateClip.source]
  const cacheDir = path.join(projDir, '.ave', 'speed')
  const clips = []
  for (const clip of state.clips) {
    const speed = speedOf(clip)
    if (speed === 1) {
      clips.push(clip)
      continue
    }
    const length = clip.outTime - clip.inTime
    const key = `${speed}x_${Math.round(clip.inTime * 1000)}-${Math.round(clip.outTime * 1000)}_${num}-${den}${bakeTag(quality)}__${clip.source}`
    const out = path.join(cacheDir, key)
    if (!sourcesMeta[key]) {
      const input = path.join(publicDir, clip.source)
      const fresh = existsSync(out) && statSync(out).mtimeMs >= statSync(input).mtimeMs
      if (!fresh) {
        mkdirSync(cacheDir, { recursive: true })
        const streams = execSync(`ffprobe -v error -show_entries stream=codec_type,pix_fmt -of csv=p=0 "${input}"`, {
          encoding: 'utf-8',
        })
          .trim()
          .split('\n')
        const pixFmt =
          streams
            .find((l) => l.startsWith('video'))
            ?.split(',')[1]
            ?.trim() || 'yuv420p'
        const audio = streams.some((l) => l.startsWith('audio')) ? `-map 0:a:0 -filter:a "${atempoChain(speed)}"` : ''
        await bake(
          'speed',
          projDir,
          clip.source,
          `ffmpeg -y -v error -ss ${clip.inTime} -t ${length} -i "${input}" -map 0:v:0 -filter:v "setpts=(PTS-STARTPTS)/${speed},fps=${num}/${den}" ${audio} ${bakeArgs(quality)} -pix_fmt ${pixFmt} "${out}"`,
          out,
        )
      } else cachedBake('speed', projDir, clip.source, out)
      sourcesMeta[key] = { ...sourcesMeta[clip.source], num, den, fps, resource: path.relative(projDir, out) }
    }
    const { speed: _speed, ...rest } = clip
    clips.push({ ...rest, source: key, inTime: 0, outTime: length / speed, __asEdited: clip })
  }
  state.clips = clips
  // A source only played at another speed is no longer read by the render.
  for (const src of Object.keys(sourcesMeta)) if (!clips.some((c) => c.source === src)) delete sourcesMeta[src]
}

/**
 * Clips that show a tracked object alone become ordinary clips of a see-through
 * file: the clip's stretch, at its speed and the edit's frame rate, with its
 * blur and outline baked on the object. Everything after this sees a normal
 * source, one with transparency.
 */
async function bakeCutouts(state, sourcesMeta, projDir, publicDir, aspect) {
  const rateClip = state.clips.find((c) => (c.track ?? 0) === 0) ?? state.clips[0]
  const { num, den, fps } = sourcesMeta[rateClip.source]
  const cacheDir = path.join(projDir, '.ave', 'cutout-video')
  const clips = []
  for (const clip of state.clips) {
    if (!clip.cutout) {
      clips.push(clip)
      continue
    }
    const cutout = readCutout(projDir, clip.cutout.id)
    if (cutout?.source !== clip.source)
      throw new Error(`The tracked object on a layer of ${clip.source} is gone: delete that layer and track it again.`)
    const speed = speedOf(clip)
    const effects = clipEffects(clip.filters)
    // The layer's size on the output frame, which the effects are sized by.
    const frame = outputFrameFor(aspect)
    const box = layerBox(clip.layout ?? defaultClipLayout(clip.track ?? 1), outputBandFor(aspect))
    const on = { box, frame: Math.min(frame.width, frame.height) }
    const hash = createHash('sha1')
      .update(
        JSON.stringify([clip.cutout.id, clip.source, clip.inTime, clip.outTime, speed, num, den, effects, on, 'tight']),
      )
      .digest('hex')
      .slice(0, 16)
    const key = `cutout_${hash}.mkv`
    const out = path.join(cacheDir, key)
    const input = path.join(publicDir, clip.source)
    if (existsSync(out) && statSync(out).mtimeMs >= statSync(input).mtimeMs) cachedBake('cutout', projDir, key, out)
    else {
      mkdirSync(cacheDir, { recursive: true })
      // Into a .part file first, as `bake` does: a cut-off file must not be cached.
      const part = path.join(cacheDir, `.part-${process.pid}-${key}`)
      startBake(path.basename(projDir), { kind: 'cutout', source: clip.source, part })
      try {
        const span = { start: clip.inTime, end: clip.outTime, speed, rate: `${num}/${den}` }
        await bakeCutout(input, part, cutout, { ...span, ...effects, on })
        renameSync(part, out)
      } finally {
        rmSync(part, { force: true })
        endBake(path.basename(projDir))
      }
    }
    sourcesMeta[key] = {
      ...sourcesMeta[clip.source],
      num,
      den,
      fps,
      resource: path.relative(projDir, out),
      alpha: true,
    }
    const { cutout: _, speed: _speed, filters = [], ...rest } = clip
    clips.push({
      ...rest,
      source: key,
      inTime: 0,
      outTime: (clip.outTime - clip.inTime) / speed,
      // The effects are on the object already: on the whole picture they would undo it.
      filters: filters.filter((f) => f?.type !== 'blur' && f?.type !== 'outline'),
      __asEdited: clip,
    })
  }
  state.clips = clips
}

/** How many frames a video has at `fps`, read off its video stream (the container can run longer, on its audio). */
function getVideoFrames(videoPath, fps) {
  const raw = execSync(
    `ffprobe -v error -select_streams v:0 -show_entries stream=duration:format=duration -of default=nw=1:nk=1 "${videoPath}"`,
    { encoding: 'utf-8' },
  )
    .trim()
    .split(/\n/)
    .map(parseFloat)
    .find((d) => d > 0)
  return raw ? Math.floor(raw * fps + 1e-3) : Infinity
}

function getDurationRaw(videoPath) {
  const raw = execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${videoPath}"`, {
    encoding: 'utf-8',
  }).trim()
  return parseFloat(raw) || 0
}

// If no clips exist yet (key-moment extraction hasn't run), fall back to one
// full-length clip per source video in public/ so the editor isn't blocked. Only for a
// draft nobody has opened yet: one emptied in the editor, or by New Edit, stays empty.
function ensureClips(name) {
  const state = readEditor(name)
  if (state.clips.length > 0 || readAve(name).draftStarted) return state

  const publicDir = path.join(projectPath(name), 'public')
  if (!existsSync(publicDir)) return state

  const sourceFiles = readdirSync(publicDir)
    .filter((f) => /\.(mp4|mov|avi|mkv|webm)$/i.test(f))
    .sort()

  state.clips = sourceFiles.map((source, i) => {
    let duration = 0
    try {
      duration = getDurationRaw(path.join(publicDir, source))
    } catch {}
    return { id: `clip-${i}`, source, inTime: 0, outTime: duration }
  })

  if (state.clips.length > 0) {
    writeTimeline(name, state)
  }
  return state
}

/**
 * What a project with no saved edits renders: every video in public/, whole,
 * in the order the project page lists them, with ave.json's `backgroundMusic`
 * ("public/<file>", from the project dir) as the only audio layer. An edit brings its own music on
 * a layer of its own, so this is only for a project that has none. The project
 * keeps its look (fonts, subtitles, project-wide LUT); a leftover working
 * timeline in ave.json is ignored here.
 */
function sourcesTimeline(name, ave) {
  const projDir = projectPath(name)
  const publicDir = path.join(projDir, 'public')
  const durationOf = (file) => {
    try {
      return getDurationRaw(path.join(publicDir, file))
    } catch {
      return 0
    }
  }
  const clips = orderedVideos(projDir, ave)
    .map((source, i) => ({ id: `clip-${i}`, source, inTime: 0, outTime: durationOf(source) }))
    .filter((c) => c.outTime > 0)
  const total = clips.reduce((s, c) => s + c.outTime, 0)

  // audioClips name a file in public/, so the project-relative path drops "public/".
  const musicPath = backgroundMusicOf(name, ave)
  const music = musicPath ? path.basename(musicPath) : null
  const musicLength = music ? durationOf(music) : 0
  const audioClips =
    musicLength > 0
      ? [{ id: 'background-music', filename: music, startTime: 0, duration: Math.min(total, musicLength), volume: 1 }]
      : []

  return {
    ...timelineOf(ave),
    clips,
    textOverlays: [],
    shapes: [],
    hiddenTracks: [],
    audioClips,
    // The music replaces the sources' own sound; with none, they keep it.
    videoVolume: audioClips.length ? 0 : 1,
  }
}

/**
 * A source's transcript: the word-level `<base>.subtitle.srt` when it exists,
 * else the plain `<base>.srt`. Exported for testing, and kept in step with
 * GET/PUT /srt/:video in routes/renders.js, which picks the same way.
 */
export function srtPathFor(publicDir, baseName) {
  const subtitle = path.join(publicDir, `${baseName}.subtitle.srt`)
  return existsSync(subtitle) ? subtitle : path.join(publicDir, `${baseName}.srt`)
}

// Parse SRT timestamps ("HH:MM:SS,mmm") to seconds
// Remap subtitle entries from source video timeline into assembled timeline.
// clips: [{source, inTime, outTime}], assembledOffsets: [{assembledInSec}] per clip
function remapSubtitles(clips, assembledOffsets, publicDir, { minLine } = {}) {
  // Group clips by source so we only parse each SRT once
  const srtCache = {}
  const remapped = []

  clips.forEach((clip, i) => {
    if (clip.hideSubtitles) return
    const baseName = clip.source.replace(/\.[^.]+$/, '')
    // The same two names, in the same order, as GET /srt/:video — which is what
    // the editor reads. A project whose transcript is only `<base>.srt` (an
    // import, a library clip) showed its subtitles in the preview and rendered
    // without any, because the render looked for `.subtitle.srt` alone.
    const srtPath = srtPathFor(publicDir, baseName)
    if (!srtCache[clip.source]) {
      srtCache[clip.source] = parseSrt(srtPath)
    }
    const entries = srtCache[clip.source]
    const offset = assembledOffsets[i] // seconds into the assembled timeline where this clip starts

    // Lines the editor moved, trimmed, reworded, removed or split, in this
    // edit only (the SRT is left as it is).
    for (const line of clipSubtitleLines(clip, entries, offset, minLine)) {
      remapped.push({ start: line.start, end: line.end, text: line.text, clip: i })
    }
  })

  // Sort by start time and merge consecutive identical entries
  remapped.sort((a, b) => a.start - b.start)
  return remapped
}

// GET /api/projects/:name/editor
router.get('/editor', (req, res) => {
  const projDir = projectPath(req.params.name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })
  const state = ensureClips(req.params.name)
  // The editor previews the real output frame, so it needs the frame it will
  // be rendered into and the resolved (defaulted) subtitle placement.
  const aspect = readAspect(readAve(req.params.name))
  const frame = outputFrameFor(aspect)
  // The rate the render runs at (the first main-track clip's), so the editor
  // can count, step and snap to the frames the render will have.
  const rateClip = (state.clips ?? []).find((c) => (c.track ?? 0) === 0) ?? state.clips?.find((c) => !c.reference)
  let fps = 30
  if (rateClip) {
    try {
      fps = getFpsRaw(path.join(projDir, 'public', rateClip.source)).fps || 30
    } catch {}
  }
  res.json({
    ...state,
    fps,
    frame,
    aspectRatio: aspect,
    band: outputBandFor(aspect),
    subtitlePos: subtitlePos(state),
  })
})

// PUT /api/projects/:name/editor
router.put('/editor', (req, res) => {
  const projDir = projectPath(req.params.name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })
  const state = req.body
  if (!Array.isArray(state?.clips) || !Array.isArray(state?.textOverlays)) {
    return res.status(400).json({ error: 'Invalid editor state' })
  }
  writeTimeline(req.params.name, state)
  if (!readAve(req.params.name).draftStarted) updateAve(req.params.name, (ave) => ({ ...ave, draftStarted: true }))
  res.json({ ok: true })
})

// POST /api/projects/:name/editor/new { save?, discard? } — start a new edit: empties the
// draft, or puts the project's one video on it. Work on the draft that is in no saved edit
// is not dropped unasked: the answer is { unsaved: true } and nothing changes, until the
// call says `save` (keep it as an edit first) or `discard`.
router.post('/editor/new', (req, res) => {
  const { name } = req.params
  const projDir = projectPath(name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })
  const durationOf = (file) => {
    try {
      return getDurationRaw(path.join(projDir, 'public', file))
    } catch {
      return 0
    }
  }
  const ave = readAve(name)
  const draft = timelineOf(ave)
  const unsaved = draftUnsaved(draft, ave.edits, durationOf)
  if (unsaved && !req.body?.save && !req.body?.discard) return res.json({ unsaved: true })

  const footage = footageOf(
    orderedVideos(projDir, ave),
    listExtras(EXTRAS_DIR).map((e) => e.file),
  )
  const fresh = freshDraft(draft, footage, durationOf)
  const epoch = Date.now()
  updateAve(name, (a) => {
    if (unsaved && req.body?.save) {
      const label = `Draft ${new Date(epoch).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
      a.edits = [
        { id: `edit-${epoch}`, epoch, name: label, prompt: null, state: { ...draft, name: label } },
        ...(a.edits ?? []),
      ]
    }
    a.draftStarted = true
    return a
  })
  writeTimeline(name, fresh)
  res.json({ unsaved: false, clips: fresh.clips.length })
})

// POST /api/projects/:name/audio — upload an audio file to the project's public dir
router.post('/audio', upload.single('audio'), (req, res) => {
  const { name } = req.params
  const projDir = projectPath(name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })
  if (!req.file) return res.status(400).json({ error: 'No audio file provided' })

  const publicDir = path.join(projDir, 'public')
  mkdirSync(publicDir, { recursive: true })

  const destFilename = req.file.originalname
  const destPath = path.join(publicDir, destFilename)
  moveFile(req.file.path, destPath)

  // Get duration via ffprobe
  let duration = 0
  try {
    const raw = execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${destPath}"`, {
      encoding: 'utf-8',
    }).trim()
    duration = parseFloat(raw) || 0
  } catch {}

  res.json({ filename: destFilename, duration })
})

// POST /api/projects/:name/extras { file } — copy one of the library's extras (a funny
// clip or an instant sound, see lib/extras.js) into the project's public dir. A copy,
// not a move: the library keeps it for the next project. Answers like /audio, plus the kind.
router.post('/extras', (req, res) => {
  const { name } = req.params
  const projDir = projectPath(name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })
  const src = resolveExtra(EXTRAS_DIR, req.body?.file)
  if (!src) return res.status(404).json({ error: 'No such extra' })

  const publicDir = path.join(projDir, 'public')
  mkdirSync(publicDir, { recursive: true })
  const filename = path.basename(src)
  const dest = path.join(publicDir, filename)
  if (!existsSync(dest)) copyFileSync(src, dest)

  const { duration, width, height } = probeMedia(dest)

  res.status(201).json({ filename, duration, width, height, kind: extraKind(filename) })
})

// POST /api/projects/:name/freezes { source, time, duration? } — a freeze frame: the
// source's frame at `time` (seconds into the file) held as a short video with silent
// audio, so it plays, previews and renders like any other clip. Answers like /extras.
export const FREEZE_SECONDS = 3
router.post('/freezes', (req, res) => {
  const { name } = req.params
  const projDir = projectPath(name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })
  const source = path.basename(String(req.body?.source ?? ''))
  const src = path.join(projDir, 'public', source)
  if (!source || !existsSync(src)) return res.status(404).json({ error: 'No such source' })
  const time = Number(req.body?.time)
  if (!Number.isFinite(time) || time < 0) return res.status(400).json({ error: 'time must be seconds, 0 or more' })
  const seconds = Math.min(30, Math.max(0.5, Number(req.body?.duration) || FREEZE_SECONDS))

  const publicDir = path.join(projDir, 'public')
  const stamp = Date.now()
  const filename = `freeze-${path.parse(source).name}-${stamp}.mp4`
  const png = path.join(publicDir, `.freeze-${stamp}.png`)
  try {
    // Keep the source's frame rate and colour tags, so an HDR source is still
    // recognised as HDR and converted like the footage around it.
    const probe = JSON.parse(
      execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=avg_frame_rate,color_primaries,color_transfer,color_space',
          '-of',
          'json',
          src,
        ],
        { encoding: 'utf-8' },
      ),
    )
    const v = probe.streams?.[0] ?? {}
    const [fn, fd] = String(v.avg_frame_rate ?? '30/1')
      .split('/')
      .map(Number)
    const fps = fn > 0 && fd > 0 ? Math.round((fn / fd) * 1000) / 1000 : 30
    const tag = (flag, val) => (val && val !== 'unknown' ? [flag, val] : [])
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(time), '-i', src, '-frames:v', '1', '-update', '1', png])
    if (!existsSync(png)) return res.status(422).json({ error: 'No frame at that time' })
    execFileSync('ffmpeg', [
      '-y',
      '-v',
      'error',
      '-loop',
      '1',
      '-framerate',
      String(fps),
      '-i',
      png,
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=stereo',
      '-t',
      String(seconds),
      '-vf',
      'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '14',
      '-r',
      String(fps),
      ...tag('-color_primaries', v.color_primaries),
      ...tag('-color_trc', v.color_transfer),
      ...tag('-colorspace', v.color_space),
      '-c:a',
      'aac',
      '-shortest',
      '-movflags',
      '+faststart',
      path.join(publicDir, filename),
    ])
  } catch (e) {
    logger.error({ err: e?.message }, '[freeze] failed')
    return res.status(500).json({ error: 'Could not freeze that frame' })
  } finally {
    rmSync(png, { force: true })
  }
  const { duration, width, height } = probeMedia(path.join(publicDir, filename))
  res.status(201).json({ filename, duration: duration || seconds, width, height })
})

// POST /api/projects/:name/ave-edits — save a snapshot of editor state
router.post('/ave-edits', (req, res) => {
  const name = req.params.name
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  const state = req.body
  if (!Array.isArray(state?.clips)) return res.status(400).json({ error: 'Invalid editor state' })
  const epoch = Date.now()
  const id = `edit-${epoch}`
  updateAve(name, (ave) => {
    ave.edits = [
      { id, epoch, name: state.name ?? null, prompt: state.prompt ?? null, state },
      ...(ave.edits ?? []).filter((e) => e.id !== id),
    ]
    return ave
  })
  res.json({ filename: `${id}.json`, epoch })
})

// PUT /api/projects/:name/ave-edits/:filename — overwrite a saved edit snapshot
router.put('/ave-edits/:filename', (req, res) => {
  const { name, filename } = req.params
  const id = editIdFromFilename(filename)
  if (!id) return res.status(400).json({ error: 'Invalid filename' })
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  const state = req.body
  if (!Array.isArray(state?.clips)) return res.status(400).json({ error: 'Invalid editor state' })
  if (!(readAve(name).edits ?? []).some((e) => e.id === id)) {
    return res.status(404).json({ error: 'Edit not found' })
  }
  updateAve(name, (ave) => {
    const entry = (ave.edits ?? []).find((e) => e.id === id)
    if (entry) {
      entry.state = state
      entry.name = state.name ?? null
      entry.prompt = state.prompt ?? null
    }
    return ave
  })
  res.json({ ok: true })
})

// PATCH /api/projects/:name/ave-edits/:filename — { name } renames a saved edit.
// The snapshot carries its name too: that is what the editor reads back.
router.patch('/ave-edits/:filename', (req, res) => {
  const { name, filename } = req.params
  const id = editIdFromFilename(filename)
  if (!id) return res.status(400).json({ error: 'Invalid filename' })
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  const newName = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
  if (!newName) return res.status(400).json({ error: 'name is required' })
  if (!(readAve(name).edits ?? []).some((e) => e.id === id)) {
    return res.status(404).json({ error: 'Edit not found' })
  }
  updateAve(name, (ave) => {
    const entry = (ave.edits ?? []).find((e) => e.id === id)
    entry.name = newName
    if (entry.state) entry.state.name = newName
    return ave
  })
  res.json({ name: newName })
})

// DELETE /api/projects/:name/ave-edits/:filename — remove a saved edit snapshot.
// Renders keep their editId; it simply no longer resolves to an edit.
router.delete('/ave-edits/:filename', (req, res) => {
  const { name, filename } = req.params
  const id = editIdFromFilename(filename)
  if (!id) return res.status(400).json({ error: 'Invalid filename' })
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  if (!(readAve(name).edits ?? []).some((e) => e.id === id)) {
    return res.status(404).json({ error: 'Edit not found' })
  }
  updateAve(name, (ave) => {
    ave.edits = (ave.edits ?? []).filter((e) => e.id !== id)
    return ave
  })
  res.json({ ok: true })
})

// GET /api/projects/:name/ave-edits — list saved edit snapshots
router.get('/ave-edits', (req, res) => {
  const name = req.params.name
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  const edits = (readAve(name).edits ?? [])
    .map((e) => ({
      filename: `${e.id}.json`,
      epoch: e.epoch ?? Number(String(e.id).replace('edit-', '')),
      name: e.name ?? null,
      prompt: typeof e.prompt === 'string' && e.prompt.trim() ? e.prompt.trim() : null,
    }))
    .sort((a, b) => b.epoch - a.epoch)
  res.json(edits)
})

// GET /api/projects/:name/ave-edit/:filename — load a saved edit snapshot
router.get('/ave-edit/:filename', (req, res) => {
  const id = editIdFromFilename(req.params.filename)
  if (!id) return res.status(400).json({ error: 'Invalid filename' })
  if (!existsSync(projectPath(req.params.name))) return res.status(404).json({ error: 'Project not found' })
  const entry = (readAve(req.params.name).edits ?? []).find((e) => e.id === id)
  if (!entry) return res.status(404).json({ error: 'Edit not found' })
  res.json(entry.state ?? {})
})

// POST /api/projects/:name/editor/render
// Projects whose render is still baking, before melt starts and isRunning sees it.
/** Projects whose render is baking now (before melt starts), for the reel queue. */
export function rendersPreparing() {
  return [...preparing]
}

/**
 * Prepare and start one render: bake the sources, write config.mlt, hand off to
 * melt. Answers on `res` once melt has started ({ renderId }) or it failed.
 * Callers have already checked the project is free.
 */
async function prepareRender(req, res) {
  const name = req.params.name
  preparing.add(name)
  const t0 = performance.now()
  const clips = Array.isArray(req.body?.clips) ? req.body.clips.length : null
  const quality = renderQualityOf(req.body?.quality)
  const editId = typeof req.body?.editId === 'string' ? req.body.editId : null
  log.info(
    { project: name, quality, editId, clips },
    `${name}: render requested (${quality}, ${clips ?? 'saved'} clips${editId ? `, edit ${editId}` : ''})`,
  )
  const background = req.body?.background === true
  if (background) backgroundRenders.add(name)
  try {
    await renderEdit(req, res)
    if (res.statusCode < 400)
      log.info({ project: name, ms: since(t0) }, `${name}: render prepared in ${since(t0)}ms, melt handed off`)
  } catch (err) {
    // The bake that failed has already logged its ffmpeg stderr; one line here.
    log.error(
      { project: name, ms: since(t0), error: err.message },
      `${name}: render failed while preparing after ${since(t0)}ms: ${err.message.split('\n')[0]}`,
    )
    if (!res.headersSent) res.status(500).json({ error: err.message })
  } finally {
    preparing.delete(name)
    backgroundRenders.delete(name)
  }
}

// Renders asked for with `queue: true` answer at once and run in the
// background, one after another per project (they share config.mlt and the
// project's bakes, so two cannot run together). Without `queue` the route keeps
// answering when melt has started, with the render id: the reel queue and the
// tests need it.
const renderQueues = new Map() // project -> [{ body }]
const draining = new Set()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const isBusy = (name) => isRunning(name) || preparing.has(name)

async function drainRenders(name) {
  if (draining.has(name)) return
  draining.add(name)
  try {
    const queue = renderQueues.get(name) ?? []
    while (queue.length) {
      while (isBusy(name)) await sleep(1000)
      const { body } = queue.shift()
      const reply = {
        statusCode: 200,
        headersSent: false,
        body: null,
        status(c) {
          this.statusCode = c
          return this
        },
        json(b) {
          this.body = b
          this.headersSent = true
          return this
        },
      }
      await prepareRender({ params: { name }, body }, reply)
      if (reply.statusCode >= 400) {
        const error = reply.body?.error ?? `render failed (${reply.statusCode})`
        log.error({ project: name, error }, `${name}: queued render failed: ${error.split('\n')[0]}`)
        // The failure belongs on the project: no render record exists yet.
        const id = String(Date.now())
        updateAve(name, (ave) => {
          ave.renders = [
            {
              id,
              timestamp: Number(id),
              status: 'failed',
              editId: body?.editId ?? null,
              quality: renderQualityOf(body?.quality),
              error: error.slice(0, 500),
            },
            ...(ave.renders ?? []),
          ]
          return ave
        })
      }
    }
  } finally {
    draining.delete(name)
  }
}

router.post('/editor/render', async (req, res) => {
  const name = req.params.name
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  if (req.body?.queue === true) {
    const queue = renderQueues.get(name) ?? []
    renderQueues.set(name, queue)
    queue.push({ body: req.body })
    const position = queue.length - 1 + (isBusy(name) ? 1 : 0)
    log.info({ project: name, position }, `${name}: render queued (position ${position})`)
    res.status(202).json({ queued: true, position })
    drainRenders(name)
    return
  }
  if (isBusy(name)) {
    log.warn(
      { project: name, running: isRunning(name), preparing: preparing.has(name) },
      `${name}: render refused (409), one is already ${preparing.has(name) ? 'preparing' : 'running'}`,
    )
    return res.status(409).json({ error: 'A render is already running' })
  }
  await prepareRender(req, res)
})

async function renderEdit(req, res) {
  const name = req.params.name
  const projDir = projectPath(name)

  // Use state from request body (sent by UI with current in-memory state) so that
  // unsaved edits are always up-to-date even if auto-save hasn't flushed yet.
  // If no clips were provided/saved yet (key-moment extraction hasn't run), fall back
  // to one full-length clip per source video so render isn't blocked.
  const bodyState = Array.isArray(req.body?.clips) && req.body.clips.length ? req.body : null
  const ave = readAve(name)
  const draft = !bodyState && ave.edits.length ? ensureClips(name) : null
  const timeline = bodyState ?? (draft?.clips.length ? draft : sourcesTimeline(name, ave))
  // A layer's grade becomes its clips' own first, so a reference shows it too. From
  // here on a reference is the layer clips it stands for.
  const graded = timeline.clips.map((c) => withLayerGrade(c, timeline.layerGrades))
  const ranged = applyRenderRange({ ...timeline, clips: expandReferences(graded) })
  const state = clipPreZero(ranged.state)
  // Render quality decides the bakes as well as the final encode (see BAKE_X264).
  const quality = renderQualityOf(req.body?.quality)
  if (!state.clips.length) return res.status(400).json({ error: 'No source videos found for this project' })
  // Each clip's LUT, filter strength and colour sliders become one cube (lib/grade.js).
  state.clips = state.clips.map((c) => (c.filters ? { ...c, filters: resolveGrade(projDir, c.filters) } : c))
  const hiddenTracks = new Set(state.hiddenTracks ?? [])

  const publicDir = path.join(projDir, 'public')

  // Collect fps + pixel size info per unique source
  const sourcesMeta = {}
  for (const clip of state.clips) {
    if (!sourcesMeta[clip.source]) {
      const videoPath = path.join(publicDir, clip.source)
      try {
        sourcesMeta[clip.source] = { ...getFpsRaw(videoPath), ...getSizeRaw(videoPath), ...getColorRaw(videoPath) }
      } catch {
        sourcesMeta[clip.source] = { num: 30, den: 1, fps: 30, width: null, height: null }
      }
    }
  }
  // A source's own crop (ave.json sourceCrops) makes the cropped picture the
  // source from here on: its size is the crop's, and the first ffmpeg pass that
  // reads the original file applies it. The file itself is never changed.
  const aveForCrops = readAve(name)
  for (const [src, meta] of Object.entries(sourcesMeta)) {
    const px = sourceCropPixels(sourceCropOf(aveForCrops, src), meta.width, meta.height)
    if (!px) continue
    meta.sourceCrop = px
    meta.width = px.width
    meta.height = px.height
  }

  // The edit's own ratio (gear settings) wins; edits saved before that, and
  // renders with no state, use the project's. A project that has never chosen one
  // renders at 9:16 — readAspect never returns null, so this is always a real key.
  const aspect = Object.hasOwn(ASPECTS, state.aspectRatio) ? state.aspectRatio : readAspect(readAve(name))
  await bakeCutouts(state, sourcesMeta, projDir, publicDir, aspect)
  await bakeSpeeds(state, sourcesMeta, projDir, publicDir, quality)

  // The band (in canvas pixels) that clips render into.
  const frame = outputFrameFor(aspect)
  const band = outputBandFor(aspect)
  // Blur and outline are given in px at 1080 lines; this sizes them to the frame.
  for (const meta of Object.values(sourcesMeta)) meta.px = Math.min(frame.width, frame.height) / 1080

  // Build producers — one per unique source, no LUT property (applied as filter below).
  // Sources whose ratio differs from the band are centre-cropped to match.
  const uniqueSources = Object.keys(sourcesMeta)

  // Max quality grades in the bake: each clip's LUTs go into the ffmpeg pass
  // that reads its (often 10-bit log) source, and melt does not apply them again.
  // HDR sources keep the melt path, where the HLG conversion runs before the grade.
  if (quality === 'max') {
    for (const clip of state.clips) {
      if (clip.reference || sourcesMeta[clip.source]?.isHdr) continue
      const luts = (clip.filters ?? [])
        .filter((f) => f?.type === 'lut')
        .map((f) => f.file)
        .filter(Boolean)
      if (luts.length) clip.__bakedLuts = luts
    }
  }

  // Which ratio each clip renders at. A clip's crop filter overrides the project
  // band for that clip, so two cuts of one source can be framed differently.
  // Overlay clips render into the fixed 16:9 picture-in-picture box used by the
  // UI preview, so they are framed at 16:9 unless the clip asks for something
  // explicit.
  const ratioOfClip = (clip) => {
    const crop = clipFiltersCrop(clip.filters)
    if (crop) return crop.aspectRatio
    if ((clip.track ?? 0) > 0) return '16:9'
    return aspect
  }
  /** True when any clip of this source carries a LUT, so the source is graded. */
  const sourceIsGraded = (src) =>
    state.clips.some((c) => c.source === src && (c.filters ?? []).some((f) => f?.type === 'lut'))

  /** True when any clip of this source asks for its own crop or zoom. */
  // A layer is cropped to its own box (coverSource), from the whole picture.
  const reFramed = (src) =>
    state.clips.some((c) => c.source === src && (clipFiltersCrop(c.filters) || zoomOf(c) || (c.track ?? 0) > 0))

  // The edit runs at the first main-track clip's frame rate. Any source at a different rate
  // is retimed to it (cached in .ave/retimed) so its frames land on the timeline
  // 1:1 at true speed, with the rest of this function unchanged: everything now
  // reports the timeline's rate. Same-rate sources are left untouched. A layer
  // listed first (a 60fps screencast, say) must not set it.
  const rateClip = state.clips.find((c) => (c.track ?? 0) === 0) ?? state.clips[0]
  const { num: fpsNum, den: fpsDen, fps: refFps } = sourcesMeta[rateClip.source]
  for (const src of uniqueSources) {
    const meta = sourcesMeta[src]
    meta.resource ??= `public/${src}`
    meta.retimed = false
    if (Math.abs(meta.fps - refFps) < 0.01) continue
    // A re-framed source is retimed at its own aspect so the per-ratio producer
    // crop still has the pixels; otherwise bake the project-band crop in here.
    const crop = reFramed(src) ? null : cropFor(meta.width, meta.height, aspect)
    meta.resource = await retimeSource(projDir, publicDir, src, meta, fpsNum, fpsDen, crop, band, quality)
    meta.num = fpsNum
    meta.den = fpsDen
    meta.fps = refFps
    meta.retimed = true
    meta.bakedCrop = Boolean(crop)
  }
  // How far each source can play, so a clip that asks for more holds its last frame.
  for (const src of uniqueSources) {
    const meta = sourcesMeta[src]
    try {
      meta.frames = getVideoFrames(path.join(projDir, meta.resource), meta.fps)
    } catch {
      meta.frames = Infinity
    }
  }

  // Producers are keyed by the frame each clip actually renders at, not by source
  // alone: two cuts of the same footage can be framed differently. The stretch
  // flag is part of the key because it changes the filter, not just the numbers.
  // A layer without a crop of its own is framed to cover its box, so its box
  // is part of what tells its producer apart.
  // A layer's crop does not change this: the kept part of the picture is cut first
  // (in fractions) and then covers the same box, as the preview draws it.
  const coverBoxOf = (clip) =>
    (clip.track ?? 0) > 0 ? layerBox(clip.layout ?? defaultClipLayout(clip.track), band) : null
  const producerKeyOf = (clip) => {
    // A clip whose LUT is baked plays its own graded file, so the grade is part
    // of which producer it plays.
    const graded = clip.__bakedLuts?.length ? `\u0000lut${clip.__bakedLuts.join('|')}` : ''
    const box = coverBoxOf(clip)
    if (box) return `${clip.source}\u0000cover${box.width}x${box.height}${layerCropTag(clip)}${zoomTag(clip)}${graded}`
    const off = cropOffsetOf(clip)
    const r = cropRectOf(clip)
    const free = r ? `\u0000rect${r.x},${r.y},${r.width},${r.height}` : ''
    return `${clip.source}\u0000${ratioOfClip(clip) ?? ''}\u0000${clipFiltersCrop(clip.filters)?.stretch === true ? 'stretch' : 'crop'}\u0000${off.x},${off.y}${free}${zoomTag(clip)}${graded}`
  }
  const producerIds = {}
  const producerLines = []
  const seenProducer = new Set()
  // Each producer's inner lines (resource, HDR filters), so a still of its last
  // frame can be made from exactly what it plays.
  const producerBodies = {}
  let producerCount = 0
  for (const clip of state.clips) {
    const src = clip.source
    const ratio = ratioOfClip(clip)
    const stretch = clipFiltersCrop(clip.filters)?.stretch === true
    const key = producerKeyOf(clip)
    if (seenProducer.has(key)) continue
    seenProducer.add(key)

    const id = `producer${producerCount++}`
    producerIds[key] = id
    const meta = sourcesMeta[src]
    // Any ratio at all is enough to frame against: a clip's own ratio, or the
    // project's when it has none of its own.
    const needing = Boolean(ratio)
    // A source that needs its own framing is baked to a band-sized file by
    // ffmpeg (framedSource) and played straight — no framing filter, so melt
    // never renegotiates the frame and the affine draws it 1:1. Sources whose
    // framing is the project band's own were baked by retimeSource already.
    //
    // A retimed source contributes the retimed file (right fps) and its own
    // scaled-down pixel size, so the crop box is measured in the pixels the bake
    // will actually see.
    let framed = null
    const cover = coverBoxOf(clip)
    const luts = clip.__bakedLuts ?? []
    if (cover) {
      const dims = meta.retimed ? retimedDims(meta, band) : meta
      framed = await coverSource(projDir, meta.resource, src, cover, meta.sourceCrop, meta.retimed, {
        quality,
        luts,
        region: layerRegion(clip, dims.width, dims.height, cover),
        stretch: clipFiltersCrop(clip.filters)?.stretch === true,
        cropTag: `${layerCropTag(clip)}${zoomTag(clip)}`,
        alpha: meta.alpha,
      })
    } else if (needing && !meta.bakedCrop) {
      const dims = meta.retimed ? retimedDims(meta, band) : meta
      const own = mainFraming(clip, aspect, dims.width, dims.height)
      if (own?.fill) {
        framed = await coverSource(
          projDir,
          meta.resource,
          src,
          { width: band.width, height: band.height },
          meta.sourceCrop,
          meta.retimed,
          {
            quality,
            luts,
            region: own.region,
            stretch: own.stretch,
            cropTag: `_main${layerCropTag(clip)}${zoomTag(clip)}`,
          },
        )
      } else {
        framed = await framedSource(
          projDir,
          meta.resource,
          src,
          dims.width,
          dims.height,
          ratio,
          stretch,
          band,
          meta.sourceCrop,
          meta.retimed,
          { quality, luts, offset: own ? null : cropOffsetOf(clip), rect: own?.region ?? cropRectOf(clip) },
        )
      }
    }
    // A graded clip with no framing bake still gets its grade baked.
    if (!framed && luts.length) framed = await gradedSource(projDir, meta.resource, src, luts, quality)
    const bodyFrom = producerLines.length + 1
    producerBodies[id] = { from: bodyFrom }
    producerLines.push(
      `  <producer id="${id}" mlt_service="avcodec:video">`,
      `    <property name="resource">${framed ?? meta.resource}</property>`,
    )
    // A graded HDR source is converted to BT.709 first, so the grade LUT sees
    // the ordinary SDR signal it assumes. An ungraded one is left alone: the
    // conversion is a fix for the grade, not a look, and applied unasked it made
    // a render with no LUT at all come back colour-shifted from its source.
    if (meta.isHdr && sourceIsGraded(src)) {
      producerLines.push(
        `    <!-- ${meta.color || 'HDR'} -> BT.709 -->`,
        // 1) Transfer: the HLG curve -> the BT.709 curve (and full-range codes
        //    onto limited range). A 3D LUT is the only tool here — this ffmpeg
        //    has no zscale/placebo, and colorspace rejects the HLG transfer.
        `    <filter mlt_service="avfilter.lut3d">`,
        `      <property name="av.file">${xmlText(hlgLutPath())}</property>`,
        `    </filter>`,
        // 2) Gamut: the footage is still BT.2020 primaries. Decoded straight
        //    into the much narrower BT.709 gamut it comes out desaturated and
        //    washed, no matter how good the transfer is, so convert the matrix
        //    as well. itrc/ispace below say the signal is already BT.709-coded
        //    on those axes (the LUT above did the transfer) — only the
        //    primaries and matrix still need converting.
        `    <filter mlt_service="avfilter.colorspace">`,
        `      <property name="av.primaries">bt709</property>`,
        `      <property name="av.trc">bt709</property>`,
        `      <property name="av.space">bt709</property>`,
        `      <property name="av.range">tv</property>`,
        `      <property name="av.iprimaries">bt2020</property>`,
        `      <property name="av.ispace">bt2020nc</property>`,
        `      <property name="av.itrc">bt709</property>`,
        `      <property name="av.irange">tv</property>`,
        `    </filter>`,
      )
      // 3) Intensity: the gamut conversion above is technically right but comes
      //    out louder than the SDR shots next to it. Trim the saturation back so
      //    the corrected hue stays but the intensity matches the rest of the
      //    reel. See HDR_SATURATION.
      if (HDR_SATURATION < 1) {
        producerLines.push(
          `    <filter mlt_service="avfilter.eq">`,
          `      <property name="av.saturation">${HDR_SATURATION}</property>`,
          `    </filter>`,
        )
      }
    }
    producerBodies[id].lines = producerLines.slice(producerBodies[id].from)
    producerLines.push(`  </producer>`, ``)
  }

  // Separate main-track clips from overlay layers.
  const track0Clips = state.clips.filter((c) => (c.track ?? 0) === 0)
  // Composited in track order, higher tracks on top; the list order is just
  // the order clips were added. (Array sort is stable, so clips sharing a
  // track keep their list order.)
  const overlayClips = state.clips.filter((c) => (c.track ?? 0) > 0).sort((a, b) => (a.track ?? 0) - (b.track ?? 0))
  // A main-track clip with its own layout needs the layered path too: the
  // single-track path frames the whole playlist with one tractor-wide affine.
  const mainHasLayout = track0Clips.some((c) => c.layout)
  // A hidden main track needs the layered path too: it is the one with a
  // background to show instead, and a track that can be hidden on its own.
  const mainHidden = hiddenTracks.has(0)
  const mainHideAttr = mainHidden ? ' hide="video"' : ''
  const hasOverlays = overlayClips.length > 0 || mainHasLayout || mainHidden

  // Build main-track playlist entries and track assembled timeline in both frames and seconds.
  // Overlays do not contribute to the main timeline length; their timing is given by
  // assembledInTime/assembledOutTime and they are layered on top.
  const playlistEntries = []
  const mainFades = [] // brightness filters on the main playlist
  const assembledOffsetsSec = [] // seconds offset per clip for subtitle remapping
  const muteRanges = new Map() // clip -> {inFrame, outFrame} on the reference timeline

  // Stills of a source's last frame, for clips that run past their source's end.
  const holdProducers = new Map()
  const holdIdOf = (producerId, frame, length) => {
    const key = `${producerId}@${frame}`
    const h = holdProducers.get(key) ?? { id: `holdproducer${holdProducers.size}`, producerId, frame, length: 0 }
    h.length = Math.max(h.length, length)
    holdProducers.set(key, h)
    return h.id
  }

  // Every position is taken from the editor's seconds (see clipFrames), so the
  // main track lines up with the layers timed against it.
  let assembledSecOffset = 0
  let assembledFrameOffset = 0
  for (const clip of track0Clips) {
    const producerId = producerIds[producerKeyOf(clip)]

    // A deleted clip's slot stays empty: a blank holds the timeline in place.
    assembledSecOffset += clip.gapBefore > 0 ? clip.gapBefore : 0
    const f = clipFrames({
      start: assembledSecOffset,
      end: assembledSecOffset + clipLen(clip),
      inTime: clip.inTime,
      fps: refFps,
      srcFrames: sourcesMeta[clip.source].frames,
    })
    if (f.at > assembledFrameOffset) playlistEntries.push(`    <blank length="${f.at - assembledFrameOffset}"/>`)

    // A clip's crop is realised on its producer (above), so only its other
    // filters — the LUT — go on the entry. Anything the clip does not ask for is
    // left to the timeline-wide settings (the tractor grade).
    const entryFilters = (clip.filters ?? []).filter(
      (x) => x?.type !== 'crop' && !(x?.type === 'lut' && clip.__bakedLuts?.length),
    )
    playlistEntries.push(
      ...clipEntryLines(
        producerId,
        f,
        [...clipFiltersMlt(entryFilters, sourcesMeta[clip.source]), ...rotateFilterMlt(clip)],
        holdIdOf,
      ),
    )
    mainFades.push(...mainFadeFilter(f, Math.round(layerFade(clip) * refFps)))
    muteRanges.set(clip, { inFrame: f.at, outFrame: f.at + f.length - 1 })
    assembledOffsetsSec.push(assembledSecOffset)
    assembledFrameOffset = f.at + f.length
    assembledSecOffset += clipLen(clip)
  }

  const mainTrackEndFrame = assembledFrameOffset - 1
  let overlayMaxEndFrame = 0
  let overlayMaxEndSec = 0
  for (const clip of overlayClips) {
    const start = clip.assembledInTime ?? 0
    const end = clip.assembledOutTime ?? start + clipLen(clip)
    overlayMaxEndFrame = Math.max(overlayMaxEndFrame, Math.round(end * refFps) - 1)
    overlayMaxEndSec = Math.max(overlayMaxEndSec, end)
  }
  // Text and shapes are timeline items too, and the editor ends its timeline at
  // the last of them: a closing card that is only text over black ("Full Video
  // on YouTube") was cut off here, because only video clips counted. Whatever
  // item is last sets the end; music does not (its own length is the audio's).
  for (const o of [...(state.textOverlays ?? []), ...(state.shapes ?? [])]) {
    if (!Number.isFinite(o?.outTime)) continue
    overlayMaxEndFrame = Math.max(overlayMaxEndFrame, Math.round(o.outTime * refFps) - 1)
    overlayMaxEndSec = Math.max(overlayMaxEndSec, o.outTime)
  }
  const tractorOut = Math.max(mainTrackEndFrame, overlayMaxEndFrame)
  const totalAssembledSec = Math.max(assembledSecOffset, overlayMaxEndSec)

  // Build overlay playlists: one playlist per overlay clip, so each clip can have
  // its own position and size on the output frame.
  const overlayPlaylistLines = []
  const overlayTrackLines = []
  const overlayTransitions = []
  // Sound from layers that are not muted, mixed into the main track's audio.
  const overlayAudioMix = []

  const producerIdOf = (clip) => producerIds[producerKeyOf(clip)]

  for (let i = 0; i < overlayClips.length; i++) {
    const clip = overlayClips[i]
    const layout = clip.layout ?? defaultClipLayout(clip.track ?? 1)
    const plid = `overlayplaylist${i}`
    const { lines, frames } = buildOverlayClipPlaylist({
      playlistId: plid,
      clip,
      sourcesMeta,
      refFps,
      producerIdOf,
      clipFiltersMlt,
      holdIdOf,
    })
    overlayPlaylistLines.push(...lines)
    // A hidden layer keeps its sound. Melt shows the top track that nothing has
    // composited, so leaving out the composite below is not enough: without
    // hide="video" its picture would replace the whole output.
    const hidden = hiddenTracks.has(clip.track ?? 0)
    // A muted layer (e.g. the small talking-head copy) must not silence the whole
    // output, so it is hidden from the audio, not filtered. Melt plays the top
    // track that nothing has mixed down, so one merely left out of the mix would
    // be heard instead of the main track.
    const hide = hidden ? (clip.muted ? 'both' : 'video') : clip.muted ? 'audio' : null
    overlayTrackLines.push(`      <track producer="${plid}"${hide ? ` hide="${hide}"` : ''}/>`)
    if (!clip.muted) {
      overlayAudioMix.push(
        `    <transition mlt_service="mix" in="0" out="${tractorOut}" a_track="1" b_track="${2 + i}">`,
        `      <property name="sum">1</property>`,
        `    </transition>`,
        ``,
      )
    }
    // Composite this overlay onto the accumulated output below it.
    // Track 0 is black background, track 1 is main video, track 2+ are overlays.
    // Every composite writes into track 0, where the main video already is:
    // melt leaves a transition's result on its a_track, so chaining a_track to
    // the previous overlay's track dropped every overlay from the output.
    const bTrack = 2 + i
    // A layer framed to cover its box is drawn at exactly the box's size.
    const cover = coverBoxOf(clip)
    const [gx, gy, gw, gh] = clipLayoutGeometry(layout, band).split(' ')
    const rect = cover ? `${gx} ${gy} ${cover.width} ${cover.height}` : `${gx} ${gy} ${gw} ${gh}`
    const geometry = layerGeometry(rect, frames, Math.round(layerFade(clip) * refFps))
    if (hidden) continue
    overlayTransitions.push(
      ...trackTransition({
        aTrack: 0,
        bTrack,
        inFrame: 0,
        outFrame: tractorOut,
        geometry,
        frame,
        alpha: sourcesMeta[clip.source].alpha,
      }),
    )
  }

  // Composite the main track onto the background. Without per-clip layouts that
  // is the band, once for the whole timeline; with them, one transition per clip
  // over that clip's frames, each with its own geometry.
  const mainTransitions = mainHidden
    ? []
    : mainHasLayout
      ? track0Clips.flatMap((clip) => {
          const { inFrame, outFrame } = muteRanges.get(clip)
          return trackTransition({
            aTrack: 0,
            bTrack: 1,
            inFrame,
            outFrame,
            geometry: clipLayoutGeometry(clip.layout ?? FULL_LAYOUT, band),
            frame,
          })
        })
      : [
          '    <!-- Centre the main video band on the canvas -->',
          `    <transition mlt_service="composite" in="0" out="${tractorOut}" a_track="0" b_track="1">`,
          `      <property name="geometry">0 ${band.top} ${band.width} ${band.height}</property>`,
          '    </transition>',
          '',
        ]

  // There is no edit-wide grade. A LUT is chosen per clip (a `lut` filter), so
  // two cuts of the same reel can be graded differently and an untouched clip
  // renders exactly as its source looks. The tractor-level LUT this used to put
  // on every frame (`selectedLut`) is gone; a saved edit that still carries `selectedLut` is ignored.

  // --- Video track volume ---
  // On the main playlist, not the tractor: on the tractor it scaled the mix,
  // so videoVolume 0 (footage muted under music) silenced the music as well.
  const videoVolume = typeof state.videoVolume === 'number' ? state.videoVolume : 1
  const videoVolumeFilter =
    videoVolume !== 1
      ? [
          `    <!-- Video track volume -->`,
          `    <filter mlt_service="avfilter.volume">`,
          `      <property name="av.volume">${videoVolume}</property>`,
          `    </filter>`,
          ``,
        ]
      : []

  // --- Mute filters: silence clips marked muted on any track ---
  const muteFilters = []
  // Track-0 mutes apply to the tractor when there is only the one track, and to
  // the main playlist when layers play over it. Track > 0 mutes are handled per
  // overlay track so they do not silence the main audio.
  for (const clip of track0Clips) {
    if (!clip.muted) continue
    const range = muteRanges.get(clip)
    if (!range) continue
    const { inFrame: assembledInFrame, outFrame: assembledOutFrame } = range
    muteFilters.push(
      `    <!-- Mute clip (${clip.source}) -->`,
      `    <filter mlt_service="avfilter.volume" in="${assembledInFrame}" out="${assembledOutFrame}">`,
      `      <property name="av.volume">0</property>`,
      `    </filter>`,
      ``,
    )
  }

  // --- Subtitles: remap source SRTs to assembled timeline ---
  // Only main-track clips drive subtitle timing; overlays are secondary layers
  // and their subtitles would collide with the main narrative.
  // "phrases" joins the word-per-entry transcript into readable lines after the
  // cuts are applied, so a cut word never shows up in a caption.
  const phrases = state.captionMode === 'phrases'
  // A line may be as short as one frame, like every other timeline element.
  const wordSubs = remapSubtitles(
    track0Clips.map((c) => c.__asEdited ?? c),
    assembledOffsetsSec,
    publicDir,
    { minLine: phrases ? 0 : fpsDen / fpsNum },
  )
  const remappedSubs = phrases ? groupCaptions(wordSubs, state.captionStyle) : wordSubs
  let subtitleFilter = []
  if (remappedSubs.length > 0 && state.showSubtitles !== false) {
    const srtOut = path.join(projDir, 'editor-subtitles.srt')
    writeFileSync(srtOut, buildSrt(remappedSubs), 'utf-8')
    // Placement comes from the editor (SUBTITLE_POS): `top` is the top edge of
    // the subtitle box as a percentage of frame height. geometryFor clamps that
    // into the frame; a letterboxed reel can put them in the bar below the picture.
    // The margin insets the box horizontally so text never touches the sides.
    const pos = subtitlePos(state)
    const subGeometry = geometryFor(pos, band, frame)
    const subFace = [
      `      <property name="resource">editor-subtitles.srt</property>`,
      `      <property name="family">${fontFor(state.defaultFont)}</property>`,
      ...weightLines(state.defaultFontWeight, faceFor(state.defaultFont).weight),
      ...(state.defaultFontItalic || faceFor(state.defaultFont).italic
        ? [`      <property name="style">italic</property>`]
        : []),
      `      <property name="size">${textPx(pos.size, frame)}</property>`,
      `      <property name="halign">${pos.halign}</property>`,
      `      <property name="valign">top</property>`,
    ]
    // Drawn in the preview's order. CSS paints a text-shadow over the element's
    // background and the preview text has no outline, so with a shadow: the box
    // alone first, then the shadow copies, then the face with no box and no
    // outline. Drawing the copies first let the face's 35% box darken them and
    // its black outline cover most of the offset, so the render's shadow came
    // out faint and thin next to the preview's.
    const subShadow = normaliseShadow(state.subtitleShadow)
    // The box behind the subtitles, from the text style (null = none).
    const subBox = normaliseBackground(state.subtitleBackground)
    const boxColour = subBox
      ? `0x${subBox.color}${Math.round(255 * subBox.opacity)
          .toString(16)
          .padStart(2, '0')}`
      : '0x00000000'
    const subPad = `      <property name="pad">${textPx(6, frame)}</property>`
    subtitleFilter = [
      ...(subShadow && subBox
        ? [
            `    <!-- Subtitle box -->`,
            `    <filter mlt_service="subtitle">`,
            `      <property name="geometry">${subGeometry}</property>`,
            ...subFace,
            `      <property name="fgcolour">0x00000000</property>`,
            `      <property name="bgcolour">${boxColour}</property>`,
            subPad,
            `      <property name="outline">0</property>`,
            `    </filter>`,
          ]
        : []),
      ...shadowFilters(subShadow, subGeometry, frame, (geometry, fg) => [
        `    <!-- Subtitle shadow -->`,
        `    <filter mlt_service="subtitle">`,
        `      <property name="geometry">${geometry}</property>`,
        ...subFace,
        `      <property name="fgcolour">${fg}</property>`,
        `      <property name="bgcolour">0x00000000</property>`,
        `      <property name="outline">0</property>`,
        `    </filter>`,
      ]),
      `    <!-- Subtitles -->`,
      `    <filter mlt_service="subtitle">`,
      `      <property name="resource">editor-subtitles.srt</property>`,
      `      <property name="geometry">${subGeometry}</property>`,
      `      <property name="family">${fontFor(state.defaultFont)}</property>`,
      ...weightLines(state.defaultFontWeight, faceFor(state.defaultFont).weight),
      ...(state.defaultFontItalic || faceFor(state.defaultFont).italic
        ? [`      <property name="style">italic</property>`]
        : []),
      `      <property name="size">${textPx(pos.size, frame)}</property>`,
      `      <property name="fgcolour">0xffffffff</property>`,
      // The preview's pill: black at 35%, padded (drawn above when shadowed).
      `      <property name="bgcolour">${subShadow ? '0x00000000' : boxColour}</property>`,
      subPad,
      // Without a shadow the preview glows the text dark; the outline stands in.
      // A set `subtitleOutline` (px at 1080 lines, 0 = none) is drawn as set.
      `      <property name="olcolour">0x000000ff</property>`,
      `      <property name="outline">${Number.isFinite(state.subtitleOutline) ? textPx(Math.max(0, state.subtitleOutline), frame) : subShadow ? 0 : textPx(2, frame)}</property>`,
      `      <property name="halign">${pos.halign}</property>`,
      `      <property name="valign">top</property>`,
      `    </filter>`,
      ``,
    ]
  }

  // --- Text overlays: one dynamictext filter per overlay with explicit frame range ---
  const textFilter = []
  for (const o of state.textOverlays) {
    const start = Math.max(0, o.inTime)
    const end = Math.min(totalAssembledSec, o.outTime)
    if (end <= start) continue
    const inFrame = Math.round((start * fpsNum) / fpsDen)
    const outFrame = Math.round((end * fpsNum) / fpsDen) - 1
    // Each overlay carries its own placement, set by dragging it in the editor.
    const basePos = framePos(o.pos, TEXT_POS_DEFAULT)
    // Text is drawn at the size asked for, not shrunk to fit: a line that is too
    // big runs past the frame and is clipped there.
    const oPos = basePos
    const oGeometry = geometryFor(oPos, band, frame)
    const oFace = [
      `      <property name="argument">${o.text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</property>`,
      `      <property name="family">${fontFor(o.font, state.defaultFont)}</property>`,
      ...weightLines(o.fontWeight, state.defaultFontWeight ?? faceFor(o.font, state.defaultFont).weight),
      ...(o.italic || faceFor(o.font, state.defaultFont).italic
        ? [`      <property name="style">italic</property>`]
        : []),
      `      <property name="size">${textPx(oPos.size, frame)}</property>`,
      `      <property name="halign">${oPos.halign}</property>`,
      `      <property name="valign">top</property>`,
    ]
    textFilter.push(
      ...shadowFilters(normaliseShadow(o.shadow), oGeometry, frame, (geometry, fg) => [
        `    <!-- Text shadow -->`,
        `    <filter mlt_service="dynamictext" in="${inFrame}" out="${outFrame}">`,
        `      <property name="geometry">${geometry}</property>`,
        ...oFace,
        `      <property name="fgcolour">${fg}</property>`,
        `      <property name="bgcolour">0x00000000</property>`,
        `      <property name="outline">0</property>`,
        `    </filter>`,
      ]),
      `    <!-- Text overlay: ${o.text.replace(/\n/g, ' ').slice(0, 40)} -->`,
      `    <filter mlt_service="dynamictext" in="${inFrame}" out="${outFrame}">`,
      `      <property name="argument">${o.text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</property>`,
      `      <property name="geometry">${geometryFor(oPos, band, frame)}</property>`,
      `      <property name="family">${fontFor(o.font, state.defaultFont)}</property>`,
      ...weightLines(o.fontWeight, state.defaultFontWeight ?? faceFor(o.font, state.defaultFont).weight),
      ...(o.italic || faceFor(o.font, state.defaultFont).italic
        ? [`      <property name="style">italic</property>`]
        : []),
      `      <property name="size">${textPx(oPos.size, frame)}</property>`,
      `      <property name="fgcolour">${overlayColours(o).fg}</property>`,
      `      <property name="bgcolour">${overlayColours(o).bg}</property>`,
      `      <property name="olcolour">0x000000ff</property>`,
      // A thin face over a bright picture drowns in the default 3px outline;
      // `outline: 0` drops it (pair with a background box instead).
      `      <property name="outline">${textPx(Number.isFinite(o.outline) ? Math.max(0, o.outline) : 3, frame)}</property>`,
      `      <property name="halign">${oPos.halign}</property>`,
      `      <property name="valign">top</property>`,
      `    </filter>`,
      ``,
    )
  }

  // --- Audio clips: extra tracks in multitrack ---
  const audioClips = Array.isArray(state.audioClips) ? state.audioClips : []
  const audioProducerLines = []
  const audioPlaylistLines = []
  const audioTrackLines = []
  const audioMixTransitions = []

  audioClips.forEach((ac, i) => {
    const pid = `audioproducer${i}`
    const plid = `audioplaylist${i}`
    const startFrame = Math.round((ac.startTime * fpsNum) / fpsDen)
    const durationFrames = Math.round((ac.duration * fpsNum) / fpsDen)
    const skipFrames = Math.round(((ac.skip ?? 0) * fpsNum) / fpsDen)
    const vol = ac.volume !== undefined ? ac.volume : 1

    audioProducerLines.push(
      `  <producer id="${pid}">`,
      `    <property name="resource">public/${ac.filename}</property>`,
      `    <property name="audio_index">0</property>`,
      `    <property name="video_index">-1</property>`,
      `  </producer>`,
      ``,
    )
    audioPlaylistLines.push(
      `  <playlist id="${plid}">`,
      startFrame > 0 ? `    <blank length="${startFrame}"/>` : null,
      `    <entry producer="${pid}" in="${skipFrames}" out="${skipFrames + durationFrames - 1}"/>`,
      `  </playlist>`,
      ``,
    )
    audioTrackLines.push(`      <track producer="${plid}" hide="video"/>`)
  })
  // Remove nulls from blank lines
  const flatAudioPlaylist = audioPlaylistLines.filter((l) => l !== null)

  // --- Profile ---
  // The output file matches the project's ratio, so a 16:9 edit is a true
  // 3840x2160 file and a 9:16 edit stays 2160x3840. No black bars around the
  // picture, and the UI preview (which shows the project band) matches the file.
  const gcd = (a, b) => (b ? gcd(b, a % b) : a)
  const darGcd = gcd(frame.width, frame.height)
  const profileLines = [
    `description=AVE ${aspect} (${frame.width}x${frame.height})`,
    `frame_rate_num=${fpsNum}`,
    `frame_rate_den=${fpsDen}`,
    `width=${frame.width}`,
    `height=${frame.height}`,
    `progressive=1`,
    `sample_aspect_num=1`,
    `sample_aspect_den=1`,
    `display_aspect_num=${frame.width / darGcd}`,
    `display_aspect_den=${frame.height / darGcd}`,
    `colorspace=709`,
  ]
  writeFileSync(path.join(projDir, 'ave.profile'), profileLines.join('\n') + '\n', 'utf-8')

  // --- Assemble MLT ---
  // Shapes (blur / fill regions) sit over the video but under the captions,
  // so with any shape the text and subtitles move to a tractor above them.
  // Wrapped in track order, so a higher shape track ends up over a lower one.
  const shapes = (state.shapes ?? [])
    .map((x) => ({ shape: normalizeShape(x), track: Number(x?.track) || 0 }))
    .filter((x) => x.shape)
    .sort((a, b) => a.track - b.track)
    .map((x) => x.shape)
  const tractorText = shapes.length ? [] : [...textFilter, ...subtitleFilter]

  // The stills registered above: melt's hold producer plays one frame of the
  // same file, with the same colour conversion, for as long as asked.
  const holdProducerLines = [...holdProducers.values()].flatMap((h) => [
    `  <producer id="${h.id}" mlt_service="hold">`,
    ...producerBodies[h.producerId].lines,
    `    <property name="frame">${h.frame}</property>`,
    `    <property name="length">${h.length}</property>`,
    `    <property name="out">${h.length - 1}</property>`,
    `  </producer>`,
    ``,
  ])

  let mltLines
  // Past the last clip the single-track layout has nothing to draw on; the
  // multi-track one carries a black background for the whole length.
  if (!hasOverlays && tractorOut <= mainTrackEndFrame) {
    // Single-track layout: one video playlist, audio tracks above it.
    audioClips.forEach((ac, i) => {
      const vol = ac.volume !== undefined ? ac.volume : 1
      audioMixTransitions.push(
        `    <transition mlt_service="mix" in="0" out="${tractorOut}" a_track="0" b_track="${i + 1}">`,
        `      <property name="sum">1</property>`,
        `      <property name="mix">${vol}</property>`,
        `    </transition>`,
        ``,
      )
    })

    mltLines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<mlt version="7.26" profile="ave.profile">',
      '',
      ...producerLines,
      ...holdProducerLines,
      ...audioProducerLines,
      '  <playlist id="playlist0">',
      ...playlistEntries,
      ...mainFades,
      ...videoVolumeFilter,
      '  </playlist>',
      '',
      ...flatAudioPlaylist,
      `  <tractor id="tractor0" in="0" out="${tractorOut}">`,
      '    <multitrack id="multitrack0">',
      '      <track producer="playlist0"/>',
      ...audioTrackLines,
      '    </multitrack>',
      '',
      '    <!-- Centre the video band on the canvas -->',
      '    <filter mlt_service="affine">',
      `      <property name="transition.geometry">0 ${band.top} ${band.width} ${band.height}</property>`,
      '      <property name="background">colour:black</property>',
      '    </filter>',
      '',
      ...muteFilters,
      ...tractorText,
      ...audioMixTransitions,
      '  </tractor>',
      '',
      ...consumerLines(req.body?.quality),
      '</mlt>',
    ]
  } else {
    // Multi-track layout: black background, main video track, overlay tracks, audio tracks.
    const firstAudioTrack = 2 + overlayTrackLines.length
    audioClips.forEach((ac, i) => {
      const vol = ac.volume !== undefined ? ac.volume : 1
      const bTrack = firstAudioTrack + i
      audioMixTransitions.push(
        `    <transition mlt_service="mix" in="0" out="${tractorOut}" a_track="1" b_track="${bTrack}">`,
        `      <property name="sum">1</property>`,
        `      <property name="mix">${vol}</property>`,
        `    </transition>`,
        ``,
      )
    })

    mltLines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<mlt version="7.26" profile="ave.profile">',
      '',
      '  <!-- Black background for the full canvas -->',
      '  <producer id="bgproducer" mlt_service="colour">',
      '    <property name="colour">0x000000ff</property>',
      `    <property name="length">${tractorOut + 1}</property>`,
      '  </producer>',
      '',
      ...producerLines,
      ...holdProducerLines,
      ...audioProducerLines,
      '  <playlist id="playlist0">',
      `    <entry producer="bgproducer" in="0" out="${tractorOut}"/>`,
      '  </playlist>',
      '',
      '  <playlist id="playlist1">',
      ...playlistEntries,
      ...mainFades,
      ...videoVolumeFilter,
      // Muted clips are silenced on their own playlist here, not on the tractor,
      // or they would take the sound of the layers playing over them with them.
      ...muteFilters,
      '  </playlist>',
      '',
      ...overlayPlaylistLines,
      ...flatAudioPlaylist,
      `  <tractor id="tractor0" in="0" out="${tractorOut}">`,
      '    <multitrack id="multitrack0">',
      '      <track producer="playlist0"/>',
      `      <track producer="playlist1"${mainHideAttr}/>`,
      ...overlayTrackLines,
      ...audioTrackLines,
      '    </multitrack>',
      '',
      ...mainTransitions,
      ...overlayTransitions,
      ...overlayAudioMix,
      ...tractorText,
      ...audioMixTransitions,
      '  </tractor>',
      '',
      ...consumerLines(req.body?.quality),
      '</mlt>',
    ]
  }

  // Shapes wrap the finished picture (and, above them, the text and subtitles
  // that were held back from tractor0 for that reason).
  if (shapes.length) {
    const masksDir = path.join(projDir, '.ave', 'masks')
    mkdirSync(masksDir, { recursive: true })
    const maskFor = (s) => {
      const box = shapeBox(s.layout, band)
      const file = path.join(
        masksDir,
        `${s.shape}-${frame.width}x${frame.height}-${box.x}-${box.y}-${box.w}-${box.h}.png`,
      )
      if (!existsSync(file)) {
        execFileSync('ffmpeg', shapeMaskArgs(s.shape, box, frame, file))
      }
      // melt runs in the project dir; paths in the .mlt are relative to it.
      return path.relative(projDir, file)
    }
    const { lines } = buildShapeLayers({
      shapes,
      band,
      frame,
      fps: fpsNum / fpsDen,
      tractorOut,
      innerId: 'tractor0',
      maskFor,
      topFilters: [...textFilter, ...subtitleFilter],
    })
    const at = mltLines.findIndex((l) => l.startsWith('  <consumer'))
    mltLines.splice(at, 0, ...lines)
  }

  writeFileSync(path.join(projDir, 'config.mlt'), mltLines.join('\n') + '\n', 'utf-8')

  try {
    const editIdRaw = req.body?.editId
    const editId = typeof editIdRaw === 'string' && editIdRaw ? (editIdFromFilename(editIdRaw) ?? editIdRaw) : null
    const renderId = await runRender(name, {
      meltExtraArgs: ranged.meltArgs(fpsNum / fpsDen),
      editId,
      quality: renderQualityOf(req.body?.quality),
      background: req.body?.background === true,
    })
    res.json({ renderId })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
}

export default router
