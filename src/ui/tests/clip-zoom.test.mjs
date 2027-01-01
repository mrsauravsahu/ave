import test from 'node:test'
import assert from 'node:assert/strict'
import { panBy, pictureWindow, zoomOf, FULL_PICTURE } from '../src/lib/clip-zoom.ts'
import * as server from '../../server/lib/clip-zoom.js'

const shape = (w, pic) => (w.width * pic) / w.height

test("the window has the box's shape, shrinks with the zoom and never leaves the crop", () => {
  for (const base of [FULL_PICTURE, { x: 0.1, y: 0.2, width: 0.5, height: 0.6 }])
    for (const pic of [16 / 9, 4 / 3, 9 / 16])
      for (const ratio of [9 / 16, 1, 4 / 3, 16 / 9])
        for (const zoom of [null, { scale: 2, x: 1, y: -1 }, { scale: 3.7, x: -0.4, y: 0.9 }]) {
          const w = pictureWindow(base, pic, ratio, zoom)
          assert.ok(Math.abs(shape(w, pic) - ratio) < 1e-3)
          assert.ok(w.x >= base.x - 1e-6 && w.x + w.width <= base.x + base.width + 1e-5)
          assert.ok(w.y >= base.y - 1e-6 && w.y + w.height <= base.y + base.height + 1e-5)
          assert.deepEqual(server.pictureWindow(base, pic, ratio, zoom), w, 'the render shows the same window')
        }
  assert.deepEqual(pictureWindow(FULL_PICTURE, 4 / 3, 4 / 3, { scale: 2, x: 0, y: 0 }), {
    x: 0.25,
    y: 0.25,
    width: 0.5,
    height: 0.5,
  })
})

test('zoomOf clamps, and no zoom is null, the same on both sides', () => {
  for (const zoom of [
    undefined,
    { scale: 1, x: 0, y: 0 },
    { scale: 9, x: 5, y: -5 },
    { scale: 0.2 },
    { scale: 1, x: 0.5, y: 0 },
    { scale: 'a' },
  ])
    assert.deepEqual(zoomOf({ zoom }), server.zoomOf({ zoom }))
  assert.equal(zoomOf({ zoom: { scale: 1, x: 0, y: 0 } }), null)
  assert.deepEqual(zoomOf({ zoom: { scale: 9, x: 5, y: -5 } }), { scale: 4, x: 1, y: -1 })
})

test('dragging the picture right shows more of its left, and stops at the edge', () => {
  const start = { scale: 2, x: 0, y: 0 }
  const w = pictureWindow(FULL_PICTURE, 4 / 3, 4 / 3, start)
  assert.deepEqual(panBy(start, FULL_PICTURE, w, 0.25, 0), { scale: 2, x: -0.5, y: 0 })
  assert.equal(panBy(start, FULL_PICTURE, w, 5, 0).x, -1)
  assert.equal(panBy({ scale: 1, x: 0, y: 0 }, FULL_PICTURE, FULL_PICTURE, 0.5, 0.5).x, 0, 'nothing left to show')
})
