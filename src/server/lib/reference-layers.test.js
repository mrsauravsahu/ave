import test from 'node:test'
import assert from 'node:assert/strict'
import { expandReferences } from './reference-layers.js'

const main = (id, source, inTime, outTime, extra = {}) => ({ id, source, inTime, outTime, ...extra })
const reference = (from, to, extra = {}) => ({
  id: 'ref',
  source: '',
  inTime: 0,
  outTime: to - from,
  track: 2,
  assembledInTime: from,
  assembledOutTime: to,
  reference: { track: 0 },
  layout: { x: 70, y: 5, width: 25, height: 25 },
  muted: true,
  ...extra,
})
const spans = (clips) =>
  clips.filter((c) => c.referenceId).map((c) => [c.source, c.inTime, c.outTime, c.assembledInTime, c.assembledOutTime])

test('clips without references come back untouched', () => {
  const clips = [main('a', 'a.mp4', 0, 2)]
  assert.equal(expandReferences(clips), clips)
})

test('a reference follows the cuts of the track it points at', () => {
  const clips = [main('a', 'a.mp4', 10, 12), main('b', 'b.mp4', 5, 8), reference(0, 5)]
  assert.deepEqual(spans(expandReferences(clips)), [
    ['a.mp4', 10, 12, 0, 2],
    ['b.mp4', 5, 8, 2, 5],
  ])
})

test('cutting the referenced track changes the reference with no change to it', () => {
  const ref = reference(0, 5)
  const before = spans(expandReferences([main('a', 'a.mp4', 0, 5), ref]))
  const after = spans(expandReferences([main('a', 'a.mp4', 0, 2), main('b', 'a.mp4', 3, 6), ref]))
  assert.deepEqual(before, [['a.mp4', 0, 5, 0, 5]])
  assert.deepEqual(after, [
    ['a.mp4', 0, 2, 0, 2],
    ['a.mp4', 3, 6, 2, 5],
  ])
})

test('a block trimmed inside a clip starts at the right source time', () => {
  assert.deepEqual(spans(expandReferences([main('a', 'a.mp4', 10, 20), reference(3, 6)])), [['a.mp4', 13, 16, 3, 6]])
})

test('a block starting partway through a later clip skips the earlier ones', () => {
  const clips = [main('a', 'a.mp4', 0, 2), main('b', 'b.mp4', 10, 14), reference(3, 7)]
  assert.deepEqual(spans(expandReferences(clips)), [['b.mp4', 11, 14, 3, 6]])
})

test('a gap on the main track is a gap in the reference', () => {
  const clips = [main('a', 'a.mp4', 0, 2), main('b', 'b.mp4', 0, 2, { gapBefore: 1 }), reference(0, 5)]
  assert.deepEqual(spans(expandReferences(clips)), [
    ['a.mp4', 0, 2, 0, 2],
    ['b.mp4', 0, 2, 3, 5],
  ])
})

test('a layer can be referenced too, at its own timeline position', () => {
  const layer = main('l', 'l.mp4', 4, 8, { track: 1, assembledInTime: 2, assembledOutTime: 6 })
  const clips = [main('a', 'a.mp4', 0, 9), layer, reference(3, 5, { reference: { track: 1 } })]
  assert.deepEqual(spans(expandReferences(clips)), [['l.mp4', 5, 7, 3, 5]])
})

test('only a lower track can be referenced', () => {
  const clips = [
    main('l', 'l.mp4', 0, 2, { track: 3, assembledInTime: 0, assembledOutTime: 2 }),
    reference(0, 2, { reference: { track: 3 } }),
  ]
  const expanded = expandReferences(clips)
  assert.deepEqual(spans(expanded), [])
  assert.equal(
    expanded.some((c) => c.reference),
    false,
  )
})

test('references do not chain: another reference on the target track shows nothing', () => {
  const inner = reference(0, 2, { id: 'inner', track: 1 })
  const outer = reference(0, 2, { id: 'outer', track: 2, reference: { track: 1 } })
  const pieces = expandReferences([main('a', 'a.mp4', 0, 2), inner, outer]).filter((c) => c.referenceId)
  assert.deepEqual(
    pieces.map((p) => p.referenceId),
    ['inner'],
  )
})

test('a piece takes its box and sound from the reference, its grade from the source', () => {
  const lut = { type: 'lut', lut: 'basics/warm.cube' }
  const source = main('a', 'a.mp4', 0, 2, {
    filters: [lut, { type: 'crop', aspectRatio: '9:16' }],
    layout: { x: 0, y: 0, width: 50, height: 50 },
  })
  const ref = reference(0, 2, {
    filters: [
      { type: 'crop', aspectRatio: '1:1' },
      { type: 'transition', kind: 'fade', duration: 1 },
    ],
  })
  const [piece] = expandReferences([source, ref]).filter((c) => c.referenceId)
  assert.deepEqual(piece.layout, ref.layout)
  assert.equal(piece.muted, true)
  assert.deepEqual(piece.filters, [lut, { type: 'crop', aspectRatio: '1:1' }])
})

test("a LUT on the reference replaces the source's, and sound can be turned on", () => {
  const own = { type: 'lut', lut: 'basics/cool.cube' }
  const source = main('a', 'a.mp4', 0, 2, { filters: [{ type: 'lut', lut: 'basics/warm.cube' }], muted: true })
  const [piece] = expandReferences([source, reference(0, 2, { filters: [own], muted: false })]).filter(
    (c) => c.referenceId,
  )
  assert.deepEqual(piece.filters, [own])
  assert.equal(piece.muted, false)
})
