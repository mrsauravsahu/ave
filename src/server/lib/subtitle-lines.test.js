import test from 'node:test'
import assert from 'node:assert/strict'
import { clipSubtitleLines } from './subtitle-lines.js'

const entries = [
  { start: 1, end: 2, text: 'one' },
  { start: 3, end: 4, text: 'two' },
]
const clip = (extra = {}) => ({ inTime: 0, outTime: 5, ...extra })
const spans = (lines) => lines.map((l) => [l.start, l.end, l.text])

test('lines sit where the clip puts them', () => {
  assert.deepEqual(spans(clipSubtitleLines(clip({ inTime: 0.5 }), entries, 10)), [
    [10.5, 11.5, 'one'],
    [12.5, 13.5, 'two'],
  ])
})

test('a line can be moved, trimmed, reworded and removed in the edit', () => {
  const c = clip({
    subtitleShifts: { 1000: 0.25 },
    subtitleEdits: { 1000: { start: 0.5, end: -0.25, text: 'ONE' }, 3000: { removed: true } },
  })
  assert.deepEqual(spans(clipSubtitleLines(c, entries, 0)), [[1.75, 2, 'ONE']])
})

test("a split's second half is a line of the edit's own, edited like any other", () => {
  const c = clip({
    subtitleEdits: { 1000: { end: -0.5 }, s1: { text: 'half' } },
    subtitleAdded: [{ id: 's1', start: 1.5, end: 2, text: 'one' }],
    subtitleShifts: { s1: 0.1 },
  })
  assert.deepEqual(spans(clipSubtitleLines(c, entries, 0)), [
    [1, 1.5, 'one'],
    [3, 4, 'two'],
    [1.6, 2.1, 'half'],
  ])
})

test('a line trimmed to one frame stays; shorter than the minimum is left out', () => {
  const frame = 1 / 24
  // Trimmed from 1-2s down to its last frame.
  assert.equal(clipSubtitleLines(clip({ subtitleEdits: { 1000: { start: 1 - frame } } }), entries, 0, frame).length, 2)
  assert.equal(
    clipSubtitleLines(clip({ subtitleEdits: { 1000: { start: 1 - frame / 2 } } }), entries, 0, frame).length,
    1,
  )
})

test('a line trimmed to nothing, or cut off by the clip, is left out', () => {
  assert.equal(clipSubtitleLines(clip({ subtitleEdits: { 1000: { start: 1 } } }), entries, 0).length, 1)
  assert.equal(clipSubtitleLines(clip({ outTime: 2.5 }), entries, 0).length, 1)
})

test("a part heard again takes the place of the lines in it, and goes with the clip's cut", () => {
  const c = clip({
    subtitleRetries: [{ start: 2.5, end: 4.5 }],
    subtitleAdded: [
      { id: 'r1', start: 2.6, end: 3, text: 'to', layer: 1 },
      { id: 'r2', start: 3, end: 4, text: 'two', layer: 1 },
      { id: 's', start: 3.5, end: 4, text: 'split' },
    ],
  })
  assert.deepEqual(spans(clipSubtitleLines(c, entries, 0)), [
    [1, 2, 'one'],
    [2.6, 3, 'to'],
    [3, 4, 'two'],
  ])
  assert.deepEqual(spans(clipSubtitleLines({ ...c, inTime: 3 }, entries, 0)), [[0, 1, 'two']])
})
