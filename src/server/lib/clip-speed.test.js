import test from 'node:test'
import assert from 'node:assert/strict'
import { atempoChain, clipLen, speedOf } from './clip-speed.js'
import { expandReferences } from './reference-layers.js'
import { clipSubtitleLines } from './subtitle-lines.js'

test('speed is 1 unless a clip says otherwise, and stays in range', () => {
  for (const speed of [undefined, null, 0, -2, 'fast', NaN]) assert.equal(speedOf({ speed }), 1)
  assert.equal(speedOf({ speed: 2 }), 2)
  assert.equal(speedOf({ speed: 100 }), 4)
  assert.equal(speedOf({ speed: 0.01 }), 0.25)
})

test('a faster clip is shorter on the timeline, a slower one longer', () => {
  assert.equal(clipLen({ inTime: 2, outTime: 6, speed: 2 }), 2)
  assert.equal(clipLen({ inTime: 2, outTime: 6, speed: 0.5 }), 8)
  assert.equal(clipLen({ inTime: 2, outTime: 6 }), 4)
})

test('atempo takes two passes under 0.5', () => {
  assert.equal(atempoChain(2), 'atempo=2')
  assert.equal(atempoChain(0.25), 'atempo=0.5,atempo=0.5')
})

test('a reference follows a sped-up clip through the same footage at the same speed', () => {
  const main = { id: 'a', source: 'a.mp4', inTime: 10, outTime: 18, speed: 2 } // 0..4
  const ref = {
    id: 'r',
    source: '',
    inTime: 0,
    outTime: 2,
    track: 1,
    assembledInTime: 1,
    assembledOutTime: 3,
    reference: { track: 0 },
  }
  const piece = expandReferences([main, ref]).find((c) => c.referenceId === 'r')
  assert.deepEqual([piece.inTime, piece.outTime, piece.speed], [12, 16, 2])
  assert.equal(clipLen(piece), 2)
})

test('subtitle lines land where a sped-up clip says them', () => {
  const [line] = clipSubtitleLines({ inTime: 10, outTime: 18, speed: 2 }, [{ start: 14, end: 16, text: 'hi' }], 5)
  assert.deepEqual([line.start, line.end], [7, 8])
})
