import test from 'node:test'
import assert from 'node:assert/strict'
import {
  srtPathFor,
  framingFilter,
  cropBox,
  cropOffsetOf,
  rotateOf,
  rotateFilterMlt,
  trackTransition,
  geometryInsideFrame,
  hasHdrTransfer,
  clipLayoutGeometry,
  defaultClipLayout,
  buildOverlayClipPlaylist,
  normalizeShape,
  shapeBox,
  buildShapeLayers,
  textPx,
  clipFrames,
  clipEntryLines,
  layerBox,
  layerFade,
  layerGeometry,
  weightLines,
  geometryFor,
  overlayColours,
  layerCropRegion,
  layerCropTag,
  coverFilter,
  mainFraming,
  layerRegion,
} from './editor.js'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { FRAME_W, FRAME_H } from '../lib/aspects.js'
import { bandFor } from '../lib/aspects.js'

test('stretch keeps the clip ratio inside the project band', () => {
  assert.equal(
    framingFilter(3840, 2160, 4 / 3, true, bandFor('9:16')),
    'scale=2160:1620,pad=2160:3840:(ow-iw)/2:(oh-ih)/2:black',
  )
})

test('only an explicit HDR transfer triggers the HLG conversion', () => {
  assert.equal(hasHdrTransfer('unknown,bt2020'), false)
  assert.equal(hasHdrTransfer('arib-std-b67,bt2020'), true)
})

test('clipLayoutGeometry converts percentages to band pixels', () => {
  const geometry = clipLayoutGeometry({ x: 50, y: 25, width: 50, height: 50 }, bandFor('9:16'))
  const [x, y, w, h] = geometry.split(' ').map(Number)
  assert.equal(x, Math.round(FRAME_W * 0.5))
  assert.equal(y, Math.round(FRAME_H * 0.25))
  assert.equal(w, Math.round(FRAME_W * 0.5))
  assert.equal(h, Math.round(FRAME_H * 0.5))
})

test('defaultClipLayout splits the frame for tracks 1 and 2', () => {
  assert.deepEqual(defaultClipLayout(1), { x: 50, y: 0, width: 50, height: 100 })
  assert.deepEqual(defaultClipLayout(2), { x: 0, y: 0, width: 50, height: 100 })
  const other = defaultClipLayout(3)
  assert.equal(other.width, 50)
  assert.equal(other.height, 50)
})

test('buildOverlayClipPlaylist inserts a leading blank for assembledInTime', () => {
  const { lines } = buildOverlayClipPlaylist({
    playlistId: 'overlayplaylist0',
    clip: { source: 'a.mp4', inTime: 0, outTime: 2, assembledInTime: 1, assembledOutTime: 3, track: 1 },
    sourcesMeta: { 'a.mp4': { fps: 30 } },
    refFps: 30,
    producerIdOf: (clip) => `producer-${clip.source}`,
    clipFiltersMlt: () => [],
  })

  const text = lines.join('\n')
  assert.ok(text.includes('<playlist id="overlayplaylist0">'))
  assert.ok(text.includes('<blank length="30"/>'))
  assert.ok(text.includes('<entry producer="producer-a.mp4" in="0" out="59"/>'))
})

test('buildOverlayClipPlaylist includes clip LUT filters', () => {
  const { lines } = buildOverlayClipPlaylist({
    playlistId: 'overlayplaylist0',
    clip: {
      source: 'a.mp4',
      inTime: 0,
      outTime: 1,
      assembledInTime: 0,
      assembledOutTime: 1,
      track: 1,
      filters: [{ type: 'lut', lut: 'test.cube' }],
    },
    sourcesMeta: { 'a.mp4': { fps: 30 } },
    refFps: 30,
    producerIdOf: (clip) => `producer-${clip.source}`,
    clipFiltersMlt: () => ['<!-- LUT -->', '<filter mlt_service="avfilter.lut3d">', '</filter>'],
  })

  const text = lines.join('\n')
  assert.ok(text.includes('<entry producer="producer-a.mp4" in="0" out="29">'))
  assert.ok(text.includes('avfilter.lut3d'))
})

test('normalizeShape clamps the layout and drops a shape with nothing to do', () => {
  const s = normalizeShape({
    id: 's1',
    inTime: 1,
    outTime: 3,
    shape: 'ellipse',
    layout: { x: -5, y: 10, width: 150, height: 20 },
    blur: 250,
  })
  assert.deepEqual(s.layout, { x: 0, y: 10, width: 100, height: 20 })
  assert.equal(s.blur, 100)
  assert.equal(s.fill, null)
  assert.equal(normalizeShape({ inTime: 1, outTime: 3, blur: 0 }), null, 'no blur and no fill')
  assert.equal(normalizeShape({ inTime: 3, outTime: 1, blur: 10 }), null, 'empty time range')
  assert.deepEqual(normalizeShape({ inTime: 0, outTime: 1, color: '#FF3366', opacity: 0.5 }).fill, {
    color: '#ff3366',
    opacity: 0.5,
  })
})

test('buildShapeLayers nests one tractor per shape and puts captions on top', () => {
  const band = { top: 0, left: 0, width: 1920, height: 1080 }
  const frame = { width: 1920, height: 1080 }
  const shapes = [
    normalizeShape({
      id: 'a',
      inTime: 1,
      outTime: 2,
      shape: 'rect',
      layout: { x: 10, y: 10, width: 20, height: 20 },
      blur: 20,
    }),
    normalizeShape({
      id: 'b',
      inTime: 0,
      outTime: 4,
      shape: 'ellipse',
      layout: { x: 50, y: 50, width: 10, height: 10 },
      color: '#000000',
      opacity: 1,
    }),
  ]
  assert.deepEqual(shapeBox(shapes[0].layout, band), { x: 192, y: 108, w: 384, h: 216 })
  const { lines, topId } = buildShapeLayers({
    shapes,
    band,
    frame,
    fps: 30,
    tractorOut: 119,
    innerId: 'tractor0',
    maskFor: (s) => `/m/${s.id}.png`,
    topFilters: ['    <filter mlt_service="dynamictext"/>'],
  })
  const text = lines.join('\n')
  assert.equal(topId, 'shapetop')
  assert.ok(text.includes('<tractor id="shapelayer0"') && text.includes('<track producer="tractor0"/>'))
  assert.ok(text.includes('<tractor id="shapelayer1"') && text.includes('<track producer="shapelayer0"/>'))
  assert.ok(text.includes('<track producer="shapelayer1"/>'), 'the top tractor wraps the last shape')
  assert.ok(text.indexOf('id="shapetop"') < text.indexOf('dynamictext'), 'captions sit on the top tractor')
  assert.ok(text.includes('<filter mlt_service="mask_start" in="30" out="59">'))
  assert.ok(text.includes('<property name="av.sigma">20</property>'))
  assert.ok(
    text.includes('<property name="av.planes">7</property>'),
    'alpha is not blurred, so the mask edge stays hard',
  )
  assert.ok(text.includes('<property name="av.color">0x000000@1</property>'))
  assert.ok(text.includes('<property name="transition">affine</property>'), 'the mask is applied without the Qt module')
})

test('textPx scales sizes from the 1080-line preview to the output frame', () => {
  assert.equal(textPx(24, { width: 3840, height: 2160 }), 48)
  assert.equal(textPx(60, { width: 2160, height: 3840 }), 120)
  assert.equal(textPx(24, { width: 1920, height: 1080 }), 24)
})

test('clipFrames places both ends from seconds, so neighbours touch', () => {
  // 0-1.25 and 1.25-3 at 30fps: 37.5 rounds to 38 for both, no hole between.
  const a = clipFrames({ start: 0, end: 1.25, inTime: 0.35, fps: 30 })
  const b = clipFrames({ start: 1.25, end: 3, inTime: 0.2, fps: 30 })
  assert.equal(a.at + a.length, b.at)
  assert.deepEqual([a.in, a.out, a.hold], [11, 11 + a.length - 1, 0])
})

test('clipFrames holds the last frame for what the source cannot cover', () => {
  const f = clipFrames({ start: 1, end: 3, inTime: 5, fps: 30, srcFrames: 180 })
  assert.deepEqual([f.at, f.length, f.in, f.out, f.hold, f.last], [30, 60, 150, 179, 30, 179])
  const past = clipFrames({ start: 0, end: 1, inTime: 9, fps: 30, srcFrames: 180 })
  assert.deepEqual(
    [past.in, past.out, past.hold],
    [179, 179, 29],
    'an in point past the end still shows the last frame',
  )
})

test('clipEntryLines follows the source with a still of its last frame', () => {
  const f = clipFrames({ start: 0, end: 2, inTime: 0, fps: 30, srcFrames: 45 })
  const seen = []
  const lines = clipEntryLines('producer0', f, [], (id, frame, length) => {
    seen.push([id, frame, length])
    return 'holdproducer0'
  })
  assert.deepEqual(lines, [
    '    <entry producer="producer0" in="0" out="44"/>',
    '    <entry producer="holdproducer0" in="0" out="14"/>',
  ])
  assert.deepEqual(seen, [['producer0', 44, 15]])
})

test("a layer's box is even-sized pixels of the frame", () => {
  assert.deepEqual(
    layerBox({ x: 48, y: 15, width: 49.2, height: 70 }, { top: 0, left: 0, width: 3840, height: 2160 }),
    { width: 1890, height: 1512 },
  )
})

test("a fade keyframes the layer's opacity in and out on the tractor's frames", () => {
  assert.equal(layerFade({ filters: [{ type: 'transition', kind: 'fade', duration: 0.5 }] }), 0.5)
  assert.equal(layerFade({ filters: [{ type: 'transition', kind: 'cut' }] }), 0)
  assert.equal(
    layerGeometry('0 0 10 10', { at: 15, length: 60 }, 15),
    '15=0 0 10 10 0;30=0 0 10 10 1;59=0 0 10 10 1;74=0 0 10 10 0',
  )
  assert.equal(layerGeometry('0 0 10 10', { at: 15, length: 60 }, 0), '0 0 10 10')
  assert.equal(
    layerGeometry('0 0 10 10', { at: 0, length: 4 }, 15),
    '0=0 0 10 10 0;1=0 0 10 10 1;2=0 0 10 10 1;3=0 0 10 10 0',
    'a layer too short for its fade keeps its keyframes in order',
  )
})

test("weightLines sets a font weight only when one is in melt's range", () => {
  assert.deepEqual(weightLines(700), ['      <property name="weight">700</property>'])
  assert.deepEqual(
    weightLines(undefined, 600),
    ['      <property name="weight">600</property>'],
    'falls back to the project weight',
  )
  assert.deepEqual(weightLines(undefined, undefined), [])
  assert.deepEqual(weightLines(50), [])
})

test('geometryFor lets text sit in a letterbox bar, not only on the picture', () => {
  const frame = { width: 2160, height: 3840 }
  const band = bandFor('16:9-in-9:16')
  // A hook at 20% sits above the 16:9 picture (which starts at about 34%).
  assert.equal(geometryFor({ top: 20, margin: 5, size: 60 }, band, frame), '108/768:1944x3072:100')
  assert.ok(
    Number(geometryFor({ top: 99, margin: 0, size: 60 }, band, frame).split('/')[1].split(':')[0]) <= 3840 - 180,
    'a line still fits',
  )
})

test("overlayColours keeps the house look and takes an overlay's own colours", () => {
  assert.deepEqual(overlayColours({}), { fg: '0xffffffff', bg: '0x00000059' })
  assert.deepEqual(overlayColours({ color: '#FFD400', background: null }), { fg: '0xffd400ff', bg: '0x00000000' })
  assert.deepEqual(overlayColours({ color: 'nope', background: '#101010', backgroundOpacity: 1 }), {
    fg: '0xffffffff',
    bg: '0x101010ff',
  })
})

test('a crop offset slides the crop box over the slack, never off the picture', () => {
  const band = bandFor('9:16')
  // A 16:9 source cropped to 1:1 has slack across its width and none in height.
  const centred = cropBox(3840, 2160, 1, band)
  assert.equal(cropBox(3840, 2160, 1, band, { x: -1, y: 0 }).x, 0)
  assert.equal(cropBox(3840, 2160, 1, band, { x: 1, y: 0 }).x, 3840 - centred.width)
  assert.equal(cropBox(3840, 2160, 1, band, { x: 0, y: 0 }).x, centred.x)
  // Out-of-range offsets are clamped, and an axis with no slack cannot move.
  assert.equal(cropBox(3840, 2160, 1, band, { x: 9, y: -9 }).x, 3840 - centred.width)
  assert.equal(cropBox(3840, 2160, 1, band, { x: 0, y: -1 }).y, centred.y)
})

test('a band narrower than the footage scales the whole picture down, never crops in', () => {
  // 4K 4:3 and 16:9 footage in a 2160-wide band (4:3 or 16:9 in 9:16): no crop at all.
  assert.deepEqual(cropBox(3840, 2880, 4 / 3, bandFor('4:3-in-9:16')), { width: 3840, height: 2880, x: 0, y: 0 })
  assert.deepEqual(cropBox(3840, 2160, 16 / 9, bandFor('16:9-in-9:16')), { width: 3840, height: 2160, x: 0, y: 0 })
  assert.match(framingFilter(3840, 2880, 4 / 3, false, bandFor('4:3-in-9:16')), /^crop=3840:2880:0:0,scale=2160:1620:/)
  // 4:3 footage in a 16:9 band still loses only top and bottom.
  assert.deepEqual(cropBox(3840, 2880, 16 / 9, bandFor('16:9-in-9:16')), { width: 3840, height: 2160, x: 0, y: 360 })
})

test('framingFilter crops where the offset asks', () => {
  const band = bandFor('9:16')
  assert.match(framingFilter(3840, 2160, 1, false, band, { x: -1, y: 0 }), /^crop=2160:2160:0:0,/)
  assert.match(framingFilter(3840, 2160, 1, false, band, { x: 0, y: 0 }), /^crop=2160:2160:840:0,/)
})

test("cropOffsetOf reads the clip's crop filter and defaults to centred", () => {
  assert.deepEqual(cropOffsetOf({}), { x: 0, y: 0 })
  assert.deepEqual(cropOffsetOf({ filters: [{ type: 'crop', aspectRatio: '1:1', offsetX: -0.5, offsetY: 2 }] }), {
    x: -0.5,
    y: 1,
  })
})

test('a rotation turns the picture in its own frame, in radians', () => {
  assert.deepEqual(rotateFilterMlt({}), [])
  assert.deepEqual(rotateFilterMlt({ rotate: 0 }), [])
  const lines = rotateFilterMlt({ rotate: -90 })
  assert.ok(lines.some((l) => l.includes('mlt_service="avfilter.rotate"')))
  assert.ok(lines.some((l) => l.includes('av.angle">-1.570796')))
  assert.ok(lines.some((l) => l.includes('av.fillcolor">black')))
  // 450 is a quarter turn, and the wrap keeps it in the slider's range.
  assert.equal(rotateOf({ rotate: 450 }), 90)
  assert.equal(rotateOf({ rotate: 270 }), -90)
  assert.equal(rotateOf({}), 0)
})

test("a rectangle past the frame's edge is drawn by affine, not composite", () => {
  const frame = { width: 2160, height: 3840 }
  // What the Transform sheet writes at 100%, and at 300%.
  assert.equal(geometryInsideFrame('0 0 2160 3840', frame), true)
  assert.equal(geometryInsideFrame('-2160 -3840 6480 11520', frame), false)
  // A keyframed layer fade: judged on every rectangle it names.
  assert.equal(geometryInsideFrame('0=100 100 500 500 0;30=100 100 500 500 1', frame), true)
  assert.equal(geometryInsideFrame('0=-10 100 500 500 0;30=-10 100 500 500 1', frame), false)

  const inside = trackTransition({ aTrack: 0, bTrack: 1, inFrame: 0, outFrame: 9, geometry: '0 0 2160 3840', frame })
  assert.ok(inside.some((l) => l.includes('mlt_service="composite"')))
  assert.ok(inside.some((l) => l.includes('name="geometry">0 0 2160 3840')))

  const out = trackTransition({
    aTrack: 0,
    bTrack: 1,
    inFrame: 0,
    outFrame: 9,
    geometry: '-2160 -3840 6480 11520',
    frame,
  })
  assert.ok(out.some((l) => l.includes('mlt_service="affine"')))
  assert.ok(out.some((l) => l.includes('name="rect">-2160 -3840 6480 11520')))
})

test('a source with only a plain .srt still gets its subtitles into the render', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ave-srt-'))
  // Nothing on disk: the plain name is what the render asks for, so a transcript
  // written later is picked up without a second code path.
  assert.equal(srtPathFor(dir, 'clip'), path.join(dir, 'clip.srt'))
  writeFileSync(path.join(dir, 'clip.srt'), '', 'utf-8')
  assert.equal(srtPathFor(dir, 'clip'), path.join(dir, 'clip.srt'))
  // The word-level file wins when it is there, as it does in the editor.
  writeFileSync(path.join(dir, 'clip.subtitle.srt'), '', 'utf-8')
  assert.equal(srtPathFor(dir, 'clip'), path.join(dir, 'clip.subtitle.srt'))
  rmSync(dir, { recursive: true, force: true })
})

test('a text shadow is four fading copies stepping along the offset, before the face', async () => {
  const { shadowFilters } = await import('./editor.js')
  const frame = { width: 2160, height: 3840 }
  const lines = (g, fg) => [`${g} ${fg}`]
  const out = shadowFilters({ dx: -4, dy: 4, opacity: 0.55, color: '000000' }, '0/800:2160x3040:100', frame, lines)
  // Furthest first; offsets are pixels at 1080 lines, so x2 at 2160.
  assert.deepEqual(out, [
    '-8/808:2160x3040:100 0x00000030',
    '-6/806:2160x3040:100 0x0000004a',
    '-4/804:2160x3040:100 0x0000006a',
    '-2/802:2160x3040:100 0x0000008c',
  ])
  assert.deepEqual(shadowFilters(null, '0/0:1x1:100', frame, lines), [])
})

import { cropRectOf, freeCropFilter } from './editor.js'
import { normalizeFilter } from '../lib/clip-filters.js'
import { execFileSync } from 'node:child_process'

test('a crop filter keeps a free rectangle, clipped to the picture, and drops a full-frame one', () => {
  const f = normalizeFilter({
    type: 'crop',
    aspectRatio: '16:9',
    rect: { x: 0.1, y: 0.2, width: 0.5, height: 0.4 },
    stretch: true,
    offsetX: 1,
  })
  assert.deepEqual(f.rect, { x: 0.1, y: 0.2, width: 0.5, height: 0.4 })
  assert.equal(f.stretch, false, 'a free crop never stretches')
  const full = normalizeFilter({ type: 'crop', aspectRatio: '16:9', rect: { x: 0, y: 0, width: 1, height: 1 } })
  assert.equal(full.rect, undefined)
  assert.equal(normalizeFilter({ type: 'crop', aspectRatio: '16:9', rect: { x: 'a' } }).rect, undefined)
  assert.equal(
    normalizeFilter({ type: 'crop', rect: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } }),
    null,
    'a ratio is still required',
  )
  assert.deepEqual(cropRectOf({ filters: [f] }), f.rect)
  assert.equal(cropRectOf({ filters: [] }), null)
})

test('freeCropFilter cuts the rectangle and fits it into the band without stretching', () => {
  const band = bandFor('9:16')
  const { px, filter } = freeCropFilter(1920, 1080, { x: 0.25, y: 0.1, width: 0.5, height: 0.5 }, band)
  assert.deepEqual(px, { x: 480, y: 108, width: 960, height: 540 })
  assert.ok(filter.startsWith('crop=960:540:480:108,'))
  assert.equal(freeCropFilter(0, 0, { x: 0, y: 0, width: 0.5, height: 0.5 }, band), null)
  // Run it: the output is the band's size and the picture is centred in it.
  const dir = mkdtempSync(path.join(tmpdir(), 'ave-free-'))
  try {
    const src = path.join(dir, 'in.mp4')
    const out = path.join(dir, 'out.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=s=1920x1080:d=1:r=10',
      '-pix_fmt',
      'yuv420p',
      src,
    ])
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-filter:v', filter, '-pix_fmt', 'yuv420p', out])
    const size = execFileSync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out],
      { encoding: 'utf-8' },
    ).trim()
    assert.equal(size, `${band.width},${band.height}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// A layer's crop: the render keeps the same part of the picture the editor's preview does,
// in fractions, then fills the layer's box with it (no letterbox, no band-sized frame).
const cropClip = (crop) => ({ filters: [{ type: 'crop', stretch: false, ...crop }] })

test('a ratio crop keeps the biggest box of that ratio, in fractions of the picture', () => {
  // 9:16 out of a 3:4 picture (1512x2016): full height, three quarters of the width, centred
  const r = layerCropRegion(cropClip({ aspectRatio: '9:16' }), 1512, 2016)
  assert.deepEqual(
    [r.x, r.y, r.width, r.height].map((v) => +v.toFixed(4)),
    [0.125, 0, 0.75, 1],
  )
  // the same fractions at any size: they are not pixels
  const small = layerCropRegion(cropClip({ aspectRatio: '9:16' }), 756, 1008)
  assert.deepEqual(small, r)
})

test("a crop's offsets slide the box over the slack", () => {
  const left = layerCropRegion(cropClip({ aspectRatio: '9:16', offsetX: -1 }), 1512, 2016)
  const right = layerCropRegion(cropClip({ aspectRatio: '9:16', offsetX: 1 }), 1512, 2016)
  assert.equal(left.x, 0)
  assert.ok(Math.abs(right.x - 0.25) < 1e-9)
})

test('a free rectangle is its own region; a stretch, no crop or an unknown ratio have none', () => {
  const rect = { x: 0, y: 0, width: 0.6644, height: 0.8859 }
  assert.deepEqual(layerCropRegion(cropClip({ aspectRatio: '9:16', rect }), 1512, 2016), rect)
  assert.equal(layerCropRegion(cropClip({ aspectRatio: '9:16', stretch: true }), 1512, 2016), null)
  assert.equal(layerCropRegion({ filters: [] }, 1512, 2016), null)
  assert.equal(layerCropRegion(cropClip({ aspectRatio: '7:3' }), 1512, 2016), null)
})

test('two crops of one source name different bakes', () => {
  const tags = new Set([
    layerCropTag({ filters: [] }),
    layerCropTag(cropClip({ aspectRatio: '9:16' })),
    layerCropTag(cropClip({ aspectRatio: '9:16', offsetX: -1 })),
    layerCropTag(cropClip({ aspectRatio: '1:1' })),
    layerCropTag(cropClip({ aspectRatio: '9:16', rect: { x: 0, y: 0, width: 0.5, height: 0.5 } })),
    layerCropTag(cropClip({ aspectRatio: '9:16', stretch: true })),
  ])
  assert.equal(tags.size, 6)
})

test('the layer is cut to its kept part and then fills its box, never fitted inside the band', () => {
  const box = { width: 540, height: 960 }
  const vf = coverFilter(box, { x: 0.125, y: 0, width: 0.75, height: 1 })
  assert.match(
    vf,
    /^crop=floor\(iw\*0\.75\/2\)\*2:floor\(ih\*1\/2\)\*2:floor\(iw\*0\.125\/2\)\*2:floor\(ih\*0\/2\)\*2,scale=540:960:force_original_aspect_ratio=increase,crop=540:960,setsar=1$/,
  )
  assert.ok(!/pad=/.test(vf), 'no letterbox padding')
  assert.equal(coverFilter(box), 'scale=540:960:force_original_aspect_ratio=increase,crop=540:960,setsar=1')
  assert.equal(coverFilter(box, null, true), 'scale=540:960,setsar=1')
})

test('baking a cropped layer gives exactly the box, from the kept part of the picture', async () => {
  const { execFileSync } = await import('node:child_process')
  const dir = mkdtempSync(path.join(tmpdir(), 'ave-cover-'))
  try {
    const src = path.join(dir, 'src.mp4')
    // a 3:4 picture: red left quarter | green middle | blue right quarter
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=green:s=120x160:d=1:r=10',
      '-vf',
      'drawbox=x=0:y=0:w=30:h=160:color=red:t=fill,drawbox=x=90:y=0:w=30:h=160:color=blue:t=fill',
      '-pix_fmt',
      'yuv420p',
      src,
    ])
    const box = { width: 90, height: 160 }
    const region = layerCropRegion(cropClip({ aspectRatio: '9:16' }), 120, 160) // 9:16 of 3:4: the middle three quarters
    const out = path.join(dir, 'out.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      src,
      '-vf',
      coverFilter(box, region),
      '-frames:v',
      '1',
      '-pix_fmt',
      'yuv420p',
      out,
    ])
    const dims = execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out],
      { encoding: 'utf8' },
    ).trim()
    assert.equal(dims, '90,160')
    // the kept part is columns 15..105 of the picture: its edges are still red and blue, its middle green
    const px = (x) =>
      execFileSync(
        'ffmpeg',
        ['-v', 'error', '-i', out, '-vf', `format=rgb24,crop=1:1:${x}:80`, '-f', 'rawvideo', '-'],
        { encoding: 'buffer' },
      )
    const [r0, g0] = px(2)
    const [rm, gm] = px(45)
    assert.ok(r0 > 150 && g0 < 80, 'left edge is red (columns 15-30 of the picture)')
    assert.ok(gm > 90 && rm < 80, 'middle is green')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('in a content container a crop or a zoom never changes the box: the picture fills it', () => {
  const crop = (c) => ({ filters: [{ type: 'crop', stretch: false, ...c }] })
  const shape = ({ region }) => (region.width * 1920) / (region.height * 1080)
  for (const clip of [
    crop({ aspectRatio: '16:9' }),
    crop({ aspectRatio: '9:16' }),
    { zoom: { scale: 2.5, x: 1, y: 0 } },
    { ...crop({ aspectRatio: '1:1' }), zoom: { scale: 2 } },
  ]) {
    const f = mainFraming(clip, '4:3-in-9:16', 1920, 1080)
    assert.equal(f.fill, true)
    assert.ok(Math.abs(shape(f) - 4 / 3) < 1e-3)
  }
  // Untouched clips, and edits with no container, are framed as they always were.
  assert.equal(mainFraming({}, '4:3-in-9:16', 1920, 1080), null)
  assert.equal(mainFraming(crop({ aspectRatio: '16:9' }), '9:16', 1920, 1080), null)
  // Without a container a crop keeps its own shape, and the zoom stays inside it.
  const bars = mainFraming({ ...crop({ aspectRatio: '16:9' }), zoom: { scale: 2 } }, '9:16', 1920, 1080)
  assert.equal(bars.fill, false)
  assert.ok(Math.abs(shape(bars) - 16 / 9) < 1e-3)
})

test("a layer's zoom is a window of its box's shape; without one its crop is untouched", () => {
  assert.equal(layerRegion({ track: 1 }, 1920, 1080, { width: 500, height: 500 }), null)
  const r = layerRegion({ track: 1, zoom: { scale: 2 } }, 1920, 1080, { width: 500, height: 500 })
  assert.ok(Math.abs((r.width * 1920) / (r.height * 1080) - 1) < 1e-3)
  assert.equal(r.height, 0.5)
})
