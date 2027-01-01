import test from 'node:test'
import assert from 'node:assert/strict'
import { outlineAt, pathInBox } from '../src/lib/cutout.ts'

const outline = [
  [
    [0.1, 0.1],
    [0.3, 0.1],
    [0.3, 0.3],
  ],
]
const seeds = [{ t: 0, x: 0.1, y: 0.1, w: 0.2, h: 0.2, outline }]
const track = {
  start: 0,
  fps: 10,
  boxes: [
    [0.1, 0.1, 0.2, 0.2, 1],
    [0.5, 0.5, 0.4, 0.4, 1],
  ],
}

test('the outline moves and grows with the box followed', () => {
  const [[first]] = outlineAt(seeds, track, 0.1)
  assert.ok(Math.abs(first[0] - 0.5) < 1e-9 && Math.abs(first[1] - 0.5) < 1e-9, String(first))
  // Late in a frame's time on screen it is still that frame's box.
  assert.equal(outlineAt(seeds, track, 0.09)[0][0][0], 0.1)
  // Past either end, the nearest frame.
  assert.deepEqual(outlineAt(seeds, track, 9), outlineAt(seeds, track, 0.1))
  assert.deepEqual(outlineAt([], track, 0), [])
})

test('a path follows the part of the picture the box shows, filling it', () => {
  const dot = [[[0.5, 0.5]]]
  // A wide picture in a tall box: the sides are cut off, the middle stays put.
  assert.equal(pathInBox(dot, { width: 400, height: 200 }, { width: 100, height: 200 }), 'M50.0 100.0Z')
  assert.equal(pathInBox([[[0.25, 0]]], { width: 400, height: 200 }, { width: 100, height: 200 }), 'M-50.0 0.0Z')
  // Cropped to the left half, and stretched.
  const left = { x: 0, y: 0, width: 0.5, height: 1 }
  assert.equal(pathInBox(dot, { width: 400, height: 200 }, { width: 100, height: 200 }, left, true), 'M100.0 100.0Z')
})

test('a widened path takes in the edges, and holes go the other way round', () => {
  const picture = { width: 100, height: 100 }
  const square = (a, b) => [
    [a, a],
    [b, a],
    [b, b],
    [a, b],
  ]
  const outline = [square(0.2, 0.8), square(0.4, 0.6)]
  assert.equal(
    pathInBox(outline, picture, picture),
    'M20.0 20.0L80.0 20.0L80.0 80.0L20.0 80.0ZM40.0 60.0L60.0 60.0L60.0 40.0L40.0 40.0Z',
  )
  // A tenth of a 0.5 box of a 100 px picture: 5 px past every edge.
  const wide = pathInBox(outline, picture, picture, undefined, false, { share: 0.1, box: [0, 0, 0.5, 0.5] })
  assert.match(wide, /A5\.0 5\.0 0 1 1/)
  assert.match(wide, /M20\.0 15\.0L80\.0 15\.0L80\.0 25\.0L20\.0 25\.0Z/)
})
