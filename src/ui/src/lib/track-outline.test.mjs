import test from 'node:test'
import assert from 'node:assert/strict'
import { outlineAt } from './track-outline.ts'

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
  assert.ok(Math.abs(first[0] - 0.48) < 1e-9 && Math.abs(first[1] - 0.48) < 1e-9, String(first))
  // Past either end, the nearest frame.
  assert.deepEqual(outlineAt(seeds, track, 9), outlineAt(seeds, track, 0.1))
  assert.deepEqual(outlineAt([], track, 0), [])
})
