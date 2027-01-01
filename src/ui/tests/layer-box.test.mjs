import test from 'node:test'
import assert from 'node:assert/strict'
import { fitBoxToAspect, cropBoxLayout, scaleBox } from '../src/lib/layer-box.ts'

const px = (l, band) => (l.width / l.height) * band // a box's own width over height
const BAND = 9 / 16

test('a wide layer box becomes a tall one for a 9:16 crop, same centre, same area', () => {
  // 86% x 27% of a 9:16 band is a 16:9-ish box
  const before = { x: 7, y: 38, width: 86, height: 27.4 }
  const after = fitBoxToAspect(before, 9 / 16, BAND)
  assert.ok(Math.abs(px(after, BAND) - 9 / 16) < 0.01, 'takes the cropped shape')
  const area = (l) => l.width * l.height
  assert.ok(Math.abs(area(after) - area(before)) / area(before) < 0.02, 'keeps its size')
  assert.ok(
    Math.abs(after.x + after.width / 2 - 50) < 0.1 && Math.abs(after.y + after.height / 2 - 51.7) < 0.2,
    'keeps its centre',
  )
})

test('a box that would not fit the band is shrunk to fit', () => {
  const full = { x: 0, y: 0, width: 100, height: 100 }
  const wide = fitBoxToAspect(full, 16 / 9, BAND)
  assert.ok(wide.width <= 100 && wide.height <= 100 && wide.x >= 0 && wide.y >= 0)
  assert.ok(Math.abs(px(wide, BAND) - 16 / 9) < 0.02)
  assert.equal(wide.width, 100) // full width, a 16:9 strip
})

test('a box already at the shape is left as it is', () => {
  const full = { x: 0, y: 0, width: 100, height: 100 }
  assert.deepEqual(fitBoxToAspect(full, BAND, BAND), full)
})

test('nonsense in, the box out', () => {
  const b = { x: 1, y: 2, width: 3, height: 4 }
  assert.equal(fitBoxToAspect(b, 0, BAND), b)
  assert.equal(fitBoxToAspect(b, 1, 0), b)
})

// A 3:4 picture (0.75), shown cover-fitted in a 50% x 100% box of a 9:16 band (the default track 1 layer).
const FULL = { x: 0, y: 0, width: 1, height: 1 }
const PIC = 0.75
const covered = { x: 50, y: 0, width: 50, height: 100 }

test("a crop keeps the picture's scale and place: the box is just the part kept", () => {
  // keep the left 60% of the picture, full height
  const region = { x: 0, y: 0, width: 0.6, height: 1 }
  const before = covered
  const after = cropBoxLayout(before, FULL, region, PIC, BAND)
  // the same scale: height of the kept part is what it was (full picture height shown = scale * 1)
  // the box is narrower, and its left edge is where the picture's left edge was
  const scale = Math.max(((50 / 100) * BAND) / PIC, 1)
  const pictureLeft = (50 / 100) * BAND + ((50 / 100) * BAND) / 2 - (PIC * scale) / 2 // centre of the box minus half the picture
  assert.ok(Math.abs((after.x / 100) * BAND - pictureLeft) < 0.01, "left edge stays on the picture's left edge")
  assert.ok(Math.abs(after.height / 100 - scale) < 0.01, 'same scale')
  assert.ok(Math.abs((after.width / 100) * BAND - 0.6 * PIC * scale) < 0.01, 'width is the kept part at that scale')
})

test('cropping to the whole picture shows it at the same scale and place', () => {
  const same = cropBoxLayout(covered, FULL, FULL, PIC, BAND)
  // the box becomes the whole picture: centred where the old box was, at the cover scale
  assert.ok(Math.abs(same.x + same.width / 2 - 75) < 0.2 && Math.abs(same.y + same.height / 2 - 50) < 0.2)
})

test('a crop then its removal goes back to where the picture started', () => {
  const region = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 }
  const cropped = cropBoxLayout(covered, FULL, region, PIC, BAND)
  const back = cropBoxLayout(cropped, region, FULL, PIC, BAND)
  const whole = cropBoxLayout(covered, FULL, FULL, PIC, BAND)
  for (const k of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(back[k] - whole[k]) < 0.1, k)
})

test('scaling keeps the shape and the centre of a box', () => {
  const panel = { x: 0, y: 0, width: 100, height: 57.8125 }
  const half = scaleBox(panel, 50)
  assert.deepEqual(half, { x: 25, y: 14.453125, width: 50, height: 28.90625 })
  assert.deepEqual(scaleBox(half, 100), panel, 'and back')
})

test('a box the shape of the band still takes the same percentage on both sides', () => {
  assert.deepEqual(scaleBox({ x: 0, y: 0, width: 100, height: 100 }, 60), { x: 20, y: 20, width: 60, height: 60 })
})

test('scaling stops at the limits without changing the shape', () => {
  const tall = { x: 45, y: 0, width: 10, height: 100 }
  for (const width of [0.1, 300]) {
    const b = scaleBox(tall, width)
    assert.ok(Math.abs(b.width / b.height - 0.1) < 1e-9)
    assert.ok(b.width >= 5 - 1e-9 && b.height <= 400 + 1e-9)
  }
})
