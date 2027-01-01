import test from 'node:test'
import assert from 'node:assert/strict'
import { closeGaps, deleteVideoLayer } from '../src/lib/gaps.ts'

const main = (id, len, gapBefore) => ({ id, source: 's', inTime: 0, outTime: len, ...(gapBefore ? { gapBefore } : {}) })
const layer = (id, track, a, b, extra = {}) => ({
  id,
  source: 's',
  inTime: 0,
  outTime: b - a,
  track,
  assembledInTime: a,
  assembledOutTime: b,
  ...extra,
})
const V1 = [main('a', 2, 1), main('b', 2, 2)]
const by = (clips, id) => clips.find((c) => c.id === id)

test('V1 closes up, no other layer changes, and again changes nothing', () => {
  const clips = [...V1, layer('q', 1, 3, 5), layer('ref', 2, 0, 7, { reference: { track: 0 } })]
  const once = closeGaps(clips, 0)
  assert.ok(!('gapBefore' in by(once, 'a')) && !('gapBefore' in by(once, 'b')))
  assert.equal(by(once, 'q'), clips[2])
  assert.equal(by(once, 'ref'), clips[3])
  assert.equal(closeGaps(once, 0), once)
})

test('a layer closes up to its first clip, alone, and again changes nothing', () => {
  const clips = [...V1, layer('z', 1, 9, 10), layer('y', 1, 6, 7), layer('x', 1, 2, 3), layer('up', 2, 6, 7)]
  const once = closeGaps(clips, 1)
  assert.deepEqual(
    ['x', 'y', 'z'].map((id) => by(once, id).assembledInTime),
    [2, 3, 4],
  )
  for (const id of ['a', 'b', 'up']) assert.equal(by(once, id), by(clips, id))
  assert.equal(closeGaps(once, 1), once)
})

test('deleting a layer brings the ones above down and takes its references along', () => {
  const clips = [
    ...V1,
    layer('x', 1, 0, 1),
    layer('y', 2, 0, 1),
    layer('showsX', 3, 0, 1, { reference: { track: 1 } }),
    layer('showsY', 4, 0, 1, { reference: { track: 2 } }),
  ]
  const r = deleteVideoLayer(clips, 1)
  assert.deepEqual(
    r.map((c) => c.id),
    ['a', 'b', 'y', 'showsY'],
  )
  assert.deepEqual([by(r, 'y').track, by(r, 'showsY').track, by(r, 'showsY').reference.track], [1, 3, 1])
  assert.equal(r[0], V1[0])
})

test('V1 is emptied, the rest stay where they are', () => {
  const clips = [...V1, layer('x', 1, 0, 1), layer('ref', 2, 0, 1, { reference: { track: 0 } })]
  assert.deepEqual(deleteVideoLayer(clips, 0), [clips[2]])
})
