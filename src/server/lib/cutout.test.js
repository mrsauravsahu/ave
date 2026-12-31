import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  bakeCutout,
  boxAt,
  drawMask,
  lostStretches,
  outlineAt,
  readCutout,
  saveCutout,
  effectScale,
  reachOf,
} from './cutout.js'

const W = 640
const H = 360

const square = (a, b) => [
  [a, a],
  [b, a],
  [b, b],
  [a, b],
]

test('the outline moves and grows with the tracked box, each seed from its own frame', () => {
  const seeds = [
    { t: 2, x: 0.5, y: 0.5, w: 0.2, h: 0.2, outline: [square(0.5, 0.7)] },
    { t: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.2, outline: [square(0.1, 0.3)] },
  ]
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is ${b}`)
  // Twice as big and elsewhere, edge to edge.
  const [[first]] = outlineAt(seeds, 1.5, [0.4, 0.2, 0.4, 0.4])
  near(first[0], 0.4)
  near(first[1], 0.2)
  near(outlineAt(seeds, 0, [0.1, 0.1, 0.2, 0.2])[0][0][0], 0.1)
  near(outlineAt(seeds, 2, [0.5, 0.5, 0.2, 0.2])[0][0][0], 0.5)
})

test('the mask follows the outline and keeps its holes', () => {
  const mask = drawMask(100, 100, [square(0.2, 0.8), square(0.4, 0.6)])
  assert.equal(mask[30 * 100 + 30], 255)
  assert.equal(mask[50 * 100 + 50], 0)
  assert.equal(mask[10 * 100 + 10], 0)
})

test('reads boxes between frames and says where the track was lost', () => {
  const track = {
    start: 1,
    fps: 10,
    boxes: [
      [0, 0, 1, 1, 1],
      [0.2, 0, 1, 1, 0],
    ],
  }
  assert.ok(Math.abs(boxAt(track, 1.05)[0] - 0.1) < 1e-9)
  assert.equal(boxAt(track, 3), null)
  assert.deepEqual(lostStretches(track), [[1.1, 1.2]])
})

test('keeps a cutout under an id, and reads only ids', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-cutout-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const cutout = { source: 'a.mp4', seeds: [], track: { start: 0, fps: 30, boxes: [] } }
  const id = saveCutout(dir, cutout)
  assert.deepEqual(readCutout(dir, id), cutout)
  assert.equal(readCutout(dir, '../../etc'), null)
  assert.equal(readCutout(dir, '0'.repeat(12)), null)
})

/** A checkerboard, which blurring turns flat grey. */
function checkerboard(dir) {
  const out = path.join(dir, 'board.mp4')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    `nullsrc=s=${W}x${H}:r=30:d=3,geq=lum='if(mod(floor(X/8)+floor(Y/8),2),235,16)':cb=128:cr=128`,
    '-pix_fmt',
    'yuv420p',
    out,
  ])
  return out
}

/** The 16x16 px of RGBA around (x, y) in the frame at `t` seconds. */
const patch = (file, t, x, y) =>
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    file,
    '-ss',
    String(t),
    '-frames:v',
    '1',
    '-vf',
    `format=rgba,crop=16:16:${x - 8}:${y - 8}`,
    '-f',
    'rawvideo',
    '-',
  ])
const channel = (buf, n) => [...buf].filter((_, i) => i % 4 === n)
const alpha = (buf) => channel(buf, 3).reduce((a, b) => a + b, 0) / 256
const contrast = (buf) => Math.max(...channel(buf, 1)) - Math.min(...channel(buf, 1))

/** A box a quarter of the picture wide, on the left half until 1.5 s and then on the right. */
const cutout = {
  seeds: [
    {
      t: 0.5,
      x: 0.1,
      y: 0.3,
      w: 0.25,
      h: 0.4,
      outline: [
        [
          [0.1, 0.3],
          [0.35, 0.3],
          [0.35, 0.7],
          [0.1, 0.7],
        ],
      ],
    },
  ],
  track: {
    start: 0.5,
    fps: 30,
    boxes: Array.from({ length: 60 }, (_, i) => [i < 30 ? 0.1 : 0.65, 0.3, 0.25, 0.4, 1]),
  },
}
const LEFT = [Math.round(0.22 * W), H / 2]
const RIGHT = [Math.round(0.77 * W), H / 2]

test('the copy is see-through apart from what was followed', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-cutout-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const out = path.join(dir, 'out.mkv')

  await bakeCutout(checkerboard(dir), out, cutout, { start: 0.5, end: 2.5, rate: '30/1' })

  // Times are of the copy, which starts 0.5 s into the footage.
  const left = patch(out, 0.3, ...LEFT)
  assert.ok(alpha(left) > 250 && contrast(left) > 150, 'the object, as it was')
  assert.ok(alpha(patch(out, 0.3, ...RIGHT)) < 5, 'nothing else')
  assert.ok(alpha(patch(out, 1.3, ...RIGHT)) > 250, 'it follows')
  assert.ok(alpha(patch(out, 1.3, ...LEFT)) < 5)
})

test('blur and outline apply to the object alone', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-cutout-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const out = path.join(dir, 'out.mkv')

  const outline = { width: 24, color: 'ff0000' }
  await bakeCutout(checkerboard(dir), out, cutout, { start: 0.5, end: 2.5, rate: '30/1', blur: 60, outline })

  const inside = patch(out, 0.3, ...LEFT)
  assert.ok(alpha(inside) > 250 && contrast(inside) < 60, 'blurred')
  // Just outside the object's left edge the outline is drawn, and is red.
  const edge = patch(out, 0.3, Math.round(0.1 * W) - 6, H / 2)
  assert.ok(channel(edge, 0).some((r, i) => r > 180 && channel(edge, 1)[i] < 90 && channel(edge, 3)[i] > 180))
  assert.ok(alpha(patch(out, 0.3, ...RIGHT)) < 5)
})

test('effects are sized by how far the layer is scaled on the output', () => {
  const video = { width: 1920, height: 1080 }
  assert.equal(effectScale(video), 1)
  // A landscape source covering a 2160x3840 frame is scaled up 3840/1080 times.
  const scale = effectScale(video, { box: { width: 2160, height: 3840 }, frame: 2160 })
  assert.equal(scale, 2 / (3840 / 1080))
})

test('a wider area takes in what is near the outline, and no further', () => {
  const mask = drawMask(100, 100, [square(0.4, 0.6)], 10)
  const at = (x, y) => mask[y * 100 + x]
  assert.equal(at(50, 50), 255)
  assert.equal(at(33, 50), 255)
  assert.equal(at(27, 50), 0)
  // The corners are rounded: the same distance in every direction.
  assert.equal(at(31, 31), 0)
  assert.equal(reachOf(20, [0, 0, 0.5, 0.25], 200, 400), 20)
  assert.equal(reachOf(undefined, [0, 0, 0.5, 0.25], 200, 400), 0)
})
