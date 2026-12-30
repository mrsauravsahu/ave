import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { blurTrack, boxAt, drawMask, isTrackedCopy, lostStretches, outlineAt, probeVideo } from './tracked-blur.js'

const W = 640
const H = 360

/** A checkerboard, which blurring turns flat grey, with a tone. */
function checkerboard(dir, { rate = 30, pixFmt = 'yuv420p' } = {}) {
  const out = path.join(dir, `board-${rate}-${pixFmt}.mp4`)
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    `nullsrc=s=${W}x${H}:r=${rate}:d=3,geq=lum='if(mod(floor(X/8)+floor(Y/8),2),235,16)':cb=128:cr=128`,
    '-f',
    'lavfi',
    '-i',
    'sine=d=3',
    '-pix_fmt',
    pixFmt,
    '-c:a',
    'aac',
    out,
  ])
  return out
}

/** The spread of the 16x16 px of brightness around (x, y) at `t` seconds: ~0 once blurred. */
function contrast(file, t, x, y) {
  const raw = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-ss',
    String(t),
    '-i',
    file,
    '-frames:v',
    '1',
    '-vf',
    `crop=16:16:${x - 8}:${y - 8}`,
    '-f',
    'rawvideo',
    '-pix_fmt',
    'gray',
    '-',
  ])
  return Math.max(...raw) - Math.min(...raw)
}

/** A box a quarter of the picture wide that moves from the left half to the right at 1.5 s. */
const track = {
  start: 0.5,
  fps: 30,
  boxes: Array.from({ length: 60 }, (_, i) => [i < 30 ? 0.1 : 0.65, 0.3, 0.25, 0.4, 1]),
}
const LEFT = [Math.round(0.22 * W), H / 2]
const RIGHT = [Math.round(0.77 * W), H / 2]

for (const video of [{}, { rate: 60 }, { pixFmt: 'yuv420p10le' }]) {
  test(`blurs only the tracked box, only while tracked ${JSON.stringify(video)}`, async (t) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-blur-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const input = checkerboard(dir, video)
    const out = path.join(dir, 'out.mp4')

    await blurTrack(input, out, track, { blur: 60 })

    const sharp = (at, [x, y]) => assert.ok(contrast(out, at, x, y) > 150, `sharp at ${at}s ${x}`)
    const soft = (at, [x, y]) => assert.ok(contrast(out, at, x, y) < 60, `blurred at ${at}s ${x}`)
    sharp(0.2, LEFT)
    soft(0.8, LEFT)
    sharp(0.8, RIGHT)
    soft(2, RIGHT)
    sharp(2, LEFT)
    sharp(2.8, RIGHT)

    const [before, after] = await Promise.all([probeVideo(input), probeVideo(out)])
    assert.equal(after.deep, before.deep)
    assert.equal(after.fps, before.fps)
    assert.ok(Math.abs(after.duration - before.duration) < 0.1)
  })
}

test('boxAt blends neighbouring frames and is null outside the track', () => {
  const moving = {
    start: 1,
    fps: 10,
    boxes: [
      [0, 0, 0.1, 0.1, 1],
      [0.2, 0, 0.1, 0.1, 1],
    ],
  }
  assert.ok(Math.abs(boxAt(moving, 1.05)[0] - 0.1) < 1e-9)
  assert.equal(boxAt(moving, 0.5), null)
  assert.equal(boxAt(moving, 1.5), null)
})

test('an elliptical mask leaves its corners clear', () => {
  const rect = drawMask(100, 100, [0.25, 0.25, 0.5, 0.5], 'rect')
  const ellipse = drawMask(100, 100, [0.25, 0.25, 0.5, 0.5], 'ellipse')
  const at = (mask, x, y) => mask[y * 100 + x]
  assert.equal(at(rect, 26, 26), 255)
  assert.equal(at(ellipse, 26, 26), 0)
  assert.equal(at(ellipse, 50, 50), 255)
})

test('lostStretches joins frames the tracker lost', () => {
  const lost = { start: 2, fps: 10, boxes: [1, 0, 0, 1, 0].map((found) => [0, 0, 0.1, 0.1, found]) }
  assert.deepEqual(lostStretches(lost), [
    [2.1, 2.3],
    [2.4, 2.5],
  ])
})

test('knows its own copies from footage', () => {
  assert.ok(isTrackedCopy('ride.tracked-0a1b2c3d.mp4'))
  assert.ok(!isTrackedCopy('ride.mp4'))
  assert.ok(!isTrackedCopy('tracked-ride.mp4'))
})

test('an outline moves and grows with the tracked box, each seed from its own frame', () => {
  const square = [
    [0.1, 0.1],
    [0.3, 0.1],
    [0.3, 0.3],
    [0.1, 0.3],
  ]
  const seeds = [
    { t: 2, x: 0.5, y: 0.5, w: 0.2, h: 0.2, outline: [square.map(([x, y]) => [x + 0.4, y + 0.4])] },
    { t: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.2, outline: [square] },
  ]
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is ${b}`)
  // Twice as big and elsewhere, with a twentieth of margin on each side.
  const [[first]] = outlineAt(seeds, 1.5, [0.4, 0.2, 0.4, 0.4])
  near(first[0], 0.38)
  near(first[1], 0.18)
  near(outlineAt(seeds, 0, [0.1, 0.1, 0.2, 0.2])[0][0][0], 0.09)
  near(outlineAt(seeds, 2, [0.5, 0.5, 0.2, 0.2])[0][0][0], 0.49)
  assert.equal(outlineAt([{ t: 0, x: 0, y: 0, w: 1, h: 1 }], 0, [0, 0, 1, 1]), null)
})

test('the mask follows the outline and keeps its holes', () => {
  const ring = (a, b) => [
    [a, a],
    [b, a],
    [b, b],
    [a, b],
  ]
  const mask = drawMask(100, 100, [0.2, 0.2, 0.6, 0.6], 'outline', [ring(0.2, 0.8), ring(0.4, 0.6)])
  assert.equal(mask[30 * 100 + 30], 255)
  assert.equal(mask[50 * 100 + 50], 0)
  assert.equal(mask[10 * 100 + 10], 0)
})
