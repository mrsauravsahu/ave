import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { trackArea } from './tracking.js'

const hasTrackers = (() => {
  try {
    execFileSync('python3', ['-c', 'import cv2; cv2.TrackerCSRT_create'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()
const options = { skip: hasTrackers ? false : 'needs opencv-contrib-python-headless' }

const W = 640
const H = 360
const BOX = { w: 96, h: 64 }
/** Where the patch's left edge is at `t` seconds. */
const leftAt = (t) => 40 + 100 * t

/** A patterned patch sliding right over a darker pattern, so its position is known. */
function movingPatch(dir) {
  const out = path.join(dir, 'moving.mp4')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    `testsrc2=s=${W}x${H}:r=30:d=3,eq=brightness=-0.4:saturation=0.2`,
    '-f',
    'lavfi',
    '-i',
    `smptebars=s=${BOX.w}x${BOX.h}:r=30:d=3`,
    '-filter_complex',
    `[0:v][1:v]overlay=x='40+100*t':y=150:eval=frame`,
    '-pix_fmt',
    'yuv420p',
    out,
  ])
  return out
}

const seedAt = (t) => ({ t, x: leftAt(t) / W, y: 150 / H, w: BOX.w / W, h: BOX.h / H })

/** How far the tracked box's left edge is from the patch's, px, at frame `i`. */
const drift = (track, i) => Math.abs(track.boxes[i][0] * W - leftAt(track.start + i / track.fps))

test('follows a moving area forwards and backwards from the drawn box', options, async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-track-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const progress = []

  const track = await trackArea(
    movingPatch(dir),
    { start: 0.5, end: 2.5, seeds: [seedAt(1.5)] },
    { onProgress: (p) => progress.push(p) },
  )

  assert.equal(track.boxes.length, 60)
  for (const i of [0, 15, 30, 45, 59]) assert.ok(drift(track, i) < 12, `frame ${i} drifted ${drift(track, i)}px`)
  assert.ok(track.boxes.every((b) => b[4] === 1))
  assert.ok(progress.length > 0)
})

test('a later box corrects the track from its frame on', options, async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-track-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const elsewhere = { t: 1, x: 0.1, y: 0.05, w: 0.15, h: 0.18 }

  const track = await trackArea(movingPatch(dir), { start: 0, end: 2, seeds: [seedAt(0), elsewhere] })

  assert.ok(drift(track, 29) < 12)
  assert.ok(Math.abs(track.boxes[30][1] - elsewhere.y) < 0.01)
})

test('says why a video that cannot be read failed', options, async () => {
  await assert.rejects(trackArea('/nonexistent.mp4', { start: 0, end: 1, seeds: [seedAt(0)] }))
})
