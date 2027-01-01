import test from 'node:test'
import assert from 'node:assert/strict'
import { clipSilences, cutSilences } from '../src/lib/silences.ts'

const w = (startTime, endTime) => ({ startTime, endTime })
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.04, `${msg ?? ''} ${a} vs ${b}`)
const FULL = { x: 0, y: 0, width: 100, height: 100 }
const WORDS = [w(1, 1.5), w(1.6, 2), w(4, 5)] // silent 0-1, 2-4, 5-10
const cut = (clips, extra = {}) =>
  cutSilences(clips, {
    track: 0,
    wordsOf: () => WORDS,
    minPause: 0.6,
    fps: 30,
    layoutOf: () => FULL,
    stamp: 1,
    ...extra,
  })
/** [start, end, inTime] of every main-track clip, from the gaps. */
const mainSpans = (clips) => {
  let t = 0
  return clips
    .filter((c) => !c.track)
    .map((c) => {
      const a = t + (c.gapBefore ?? 0)
      t = a + (c.outTime - c.inTime) / (c.speed ?? 1)
      return [a, t, c.inTime]
    })
}

test('silences keep a breath round the words, and short pauses stay', () => {
  const s = clipSilences({ inTime: 0, outTime: 10 }, WORDS, 0.6)
  assert.deepEqual(
    s.map((x) => x.map((v) => +v.toFixed(2))),
    [
      [0, 0.88],
      [2.25, 3.88],
      [5.25, 10],
    ],
  )
  assert.equal(clipSilences({ inTime: 0, outTime: 10 }, WORDS, 2.5).length, 1)
  assert.deepEqual(clipSilences({ inTime: 6, outTime: 9 }, WORDS, 0.6), [[6, 9]], 'a clip with no words is one silence')
  assert.deepEqual(clipSilences({ inTime: 1.2, outTime: 1.8 }, WORDS, 0.6), [], 'an edge inside a word is not silence')
})

test('V1: every piece keeps its moment, and the footage under it is the same', () => {
  const r = cut([
    { id: 'a', source: 's', inTime: 0, outTime: 10 },
    { id: 'b', source: 'x', inTime: 1, outTime: 2 },
  ])
  assert.equal(r.count, 3)
  assert.equal(r.kept, 3)
  const spans = mainSpans(r.clips)
  assert.equal(spans.length, 3)
  for (const [a, , src] of spans.slice(0, 2)) near(a, src, 'timeline = source')
  near(spans[2][0], 10, 'the next clip did not move')
  assert.equal(r.clips.find((c) => c.id === 'b').inTime, 1)
  const quiet = r.clips.filter((c) => c.track === 1)
  for (const q of quiet) {
    near(q.assembledInTime, q.inTime)
    near(q.assembledOutTime, q.outTime)
    assert.deepEqual(q.layout, FULL)
  }
  // Speech and silence together cover the clip exactly once.
  const all = [...spans.slice(0, 2), ...quiet.map((q) => [q.assembledInTime, q.assembledOutTime])].sort(
    (p, q) => p[0] - q[0],
  )
  assert.equal(all[0][0], 0)
  all.slice(1).forEach((s, i) => assert.ok(Math.abs(s[0] - all[i][1]) < 1e-6))
  near(all.at(-1)[1], 10)
  assert.ok(Math.abs(r.seconds - 7.26) < 0.2) // up to a frame per cut
})

test('a layer: the ones above move up, references follow, the speed is kept', () => {
  const r = cut(
    [
      { id: 'm', source: 'x', inTime: 0, outTime: 9 },
      {
        id: 'l',
        source: 's',
        inTime: 0,
        outTime: 10,
        speed: 2,
        track: 1,
        assembledInTime: 3,
        assembledOutTime: 8,
        layout: { x: 5, y: 5, width: 50, height: 50 },
      },
      { id: 'top', source: 'x', inTime: 0, outTime: 1, track: 2, assembledInTime: 0, assembledOutTime: 1 },
      {
        id: 'ref',
        source: '',
        inTime: 0,
        outTime: 1,
        track: 3,
        assembledInTime: 0,
        assembledOutTime: 1,
        reference: { track: 2 },
      },
      {
        id: 'ref1',
        source: '',
        inTime: 0,
        outTime: 1,
        track: 4,
        assembledInTime: 0,
        assembledOutTime: 1,
        reference: { track: 1 },
      },
    ],
    { track: 1 },
  )
  const by = (id) => r.clips.find((c) => c.id === id)
  assert.deepEqual(
    [by('top').track, by('ref').track, by('ref').reference.track, by('ref1').reference.track],
    [3, 4, 3, 1],
  )
  assert.equal(by('m').gapBefore, undefined)
  const quiet = r.clips.filter((c) => c.track === 2)
  assert.equal(quiet.length, 3)
  for (const c of r.clips.filter((c) => c.track === 1 || c.track === 2)) {
    near(c.assembledInTime, 3 + c.inTime / 2)
    near(c.assembledOutTime - c.assembledInTime, (c.outTime - c.inTime) / 2)
    assert.equal(c.layout.width, 50)
  }
})

test('nothing silent: the same clips. Nobody speaking: nothing kept. A still is left whole', () => {
  const a = { id: 'a', source: 's', inTime: 1, outTime: 2 }
  const same = cut([a])
  assert.equal(same.count, 0)
  assert.equal(same.clips[0], a)
  assert.equal(cut([{ ...a, inTime: 6, outTime: 9 }]).kept, 0)
  assert.equal(cut([{ ...a, inTime: 6, outTime: 9 }], { skip: () => true }).count, 0)
})

test('gaps already there stay, and a cut clip loses its fade but not its grade', () => {
  const r = cut([
    {
      id: 'a',
      source: 's',
      inTime: 0,
      outTime: 5,
      gapBefore: 2,
      filters: [
        { type: 'transition', kind: 'fade' },
        { type: 'lut', lut: 'x' },
      ],
    },
  ])
  const [first] = mainSpans(r.clips)
  near(first[0], 2.88)
  assert.deepEqual(r.clips[0].filters, [{ type: 'lut', lut: 'x' }])
})
