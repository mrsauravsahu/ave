import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkBeats, fallbackStoryboard, passagesOf, storyLines, storyboard, tightenSpeech } from './reels.js'

// One word per 0.4s; a sentence ends at "road."; a 10 s silence before "later"
// starts a second passage of talk.
const said = 'watch this tractor on the wrong side of the road. he does not even look later we stopped for chai'.split(
  ' ',
)
const subtitles = said.map((w, k) => {
  const start = 100 + k * 0.4 + (k >= 15 ? 10 : 0)
  return { start, end: start + 0.35, text: w }
})
const lines = storyLines({ subtitles })
const passages = passagesOf(lines)
const act = (id, start, end) => ({ id, kind: 'action', start, end, score: 0.8 })

test("the whole clip's words become numbered phrase lines", () => {
  assert.deepEqual(
    lines.map((l) => l.id),
    ['L1', 'L2', 'L3'],
  )
  assert.equal(lines[0].text, 'watch this tractor on the wrong side of the road.')
  assert.equal(lines[1].text, 'he does not even look')
  assert.equal(lines[2].text, 'later we stopped for chai')
  assert.equal(lines[0].start, 100)
})

test('lines said without a long pause are one passage', () => {
  assert.deepEqual(
    passages.map((p) => [p.id, p.a, p.b]),
    [
      ['P1', 0, 1],
      ['P2', 2, 2],
    ],
  )
})

test("without subtitles the index's spoken moments stand in, in order", () => {
  const got = storyLines({
    candidates: [
      { id: 'm2', kind: 'speech', start: 50, end: 52, text: 'second' },
      { id: 'm1', kind: 'speech', start: 10, end: 12, text: 'first' },
      act('m3', 20, 24),
    ],
  })
  assert.deepEqual(
    got.map((l) => l.text),
    ['first', 'second'],
  )
})

test('a very long transcript is merged, never cut off', () => {
  const many = Array.from({ length: 1000 }, (_, k) => ({ start: k * 3, end: k * 3 + 1, text: `w${k}.` }))
  const got = storyLines({ subtitles: many })
  assert.ok(got.length <= 400)
  assert.equal(got.at(-1).end, 999 * 3 + 1)
  assert.match(got.at(-1).text, /w999\.$/)
})

test('the storyboard is passages with their lines, and action, by time', () => {
  const rows = storyboard(
    lines,
    [act('m1', 90, 94), act('m2', 108, 110)],
    new Map([['P1', 'car, a tractor coming the wrong way']]),
    passages,
  )
  assert.deepEqual(
    rows.map((r) => r.trim().split(' ')[0]),
    ['m1', 'P1', 'L1', 'L2', 'm2', 'P2', 'L3'],
  )
  assert.match(rows[1], /^P1 \[100\.0-10\d\.\d\] \d+\.\ds of talk; just before: car, a tractor/)
  assert.match(rows[2], /^ {2}L1 \[100\.0-10\d\.\d\] "watch this tractor/)
})

test('a passage plays whole, with a lead-in before the first word', () => {
  const { reels, extra } = checkBeats(
    { reels: [{ kind: 'story', beats: ['P1'], lead: 4, name: 'Wrong side', title: 'Tractor!' }] },
    { lines, actions: [], count: 1, duration: 200, passages },
  )
  assert.deepEqual(reels[0].ids, ['L1-L2'])
  assert.equal(reels[0].title, 'Tractor!')
  const span = extra[0]
  assert.equal(span.start, 96)
  assert.ok(span.end > lines[1].end && span.end <= lines[2].start)
  assert.equal(span.text, 'watch this tractor on the wrong side of the road. he does not even look')
})

test('spans of one passage become one cut; action between them is never kept', () => {
  const { reels } = checkBeats(
    { reels: [{ kind: 'rant', beats: ['L1', 'm2', 'L2'], name: 'x' }] },
    { lines, actions: [act('m2', 300, 302)], count: 1, duration: 400, passages },
  )
  assert.deepEqual(reels[0].ids, ['L1-L2'])
})

test('a fragment becomes its whole passage', () => {
  const { reels } = checkBeats(
    { reels: [{ kind: 'rant', beats: ['L2'], name: 'x' }] },
    { lines, actions: [], count: 1, duration: 200, passages },
  )
  assert.deepEqual(reels[0].ids, ['L1-L2'])
})

test('talk is told once: a reel whose talk is all used elsewhere is dropped', () => {
  const { reels } = checkBeats(
    {
      reels: [
        { kind: 'rant', beats: ['P1'], name: 'first' },
        { kind: 'rant', beats: ['m1', 'L2'], name: 'again' },
        { kind: 'observation', beats: ['L3'], name: 'chai' },
      ],
    },
    { lines, actions: [act('m1', 90, 92)], count: 3, duration: 200, passages },
  )
  assert.deepEqual(
    reels.map((r) => [r.name, r.ids]),
    [
      ['first', ['L1-L2']],
      ['chai', ['L3']],
    ],
  )
})

test('a talk reel keeps one nearby hook and one shot after, within the length', () => {
  const actions = [act('m1', 90, 93), act('m2', 95, 97), act('m3', 130, 133), act('m4', 900, 903)]
  const { reels } = checkBeats(
    { reels: [{ kind: 'story', beats: ['m4', 'm1', 'm2', 'P1', 'm3'], name: 'x' }] },
    { lines, actions, count: 1, duration: 1000, max: 30, passages },
  )
  // m4 is from another stretch of road; m2 would be a second hook.
  assert.deepEqual(reels[0].ids, ['m1', 'L1-L2', 'm3'])
})

test("an action reel keeps the model's action, unknown ids dropped", () => {
  const { reels } = checkBeats(
    { reels: [{ kind: 'action', beats: ['m1', 'm9', 'm2'], name: 'ride' }] },
    { lines, actions: [act('m1', 10, 13), act('m2', 50, 53)], count: 1, duration: 200, passages },
  )
  assert.deepEqual(reels[0].ids, ['m1', 'm2'])
})

test('without a model, the passage with the most said is a reel, and riding fills the rest', () => {
  const actions = [act('m1', 10, 13), act('m2', 50, 53), act('m3', 102, 104)]
  const raw = fallbackStoryboard({ lines, passages, actions, count: 2, seconds: 20, max: 30 })
  assert.deepEqual(raw.reels[0].beats, ['P1'])
  assert.equal(raw.reels[1].kind, 'action')
  // Riding under the talk is not riding footage for another reel.
  assert.ok(!raw.reels[1].beats.includes('m3'))
  const { reels } = checkBeats(raw, { lines, actions, count: 2, duration: 200, max: 30, passages })
  assert.deepEqual(reels[0].ids, ['L1-L2'])
})

test('spoken cuts lose their long pauses, fillers and stutters, but keep the lead-in', () => {
  const w = (text, start) => ({ text, start, end: start + 0.3 })
  const words = [
    w('the', 10),
    w('the', 10.35),
    w('road', 10.7),
    w('um', 11.1),
    w('is', 11.5),
    w('closed', 11.85),
    w('then', 14),
    w('we', 14.35),
    w('turned', 14.7),
  ]
  const clips = [
    { id: 'clip-0', source: 's.mp4', inTime: 2, outTime: 6, kind: 'action' },
    { id: 'clip-1', source: 's.mp4', inTime: 8, outTime: 15.3, kind: 'speech' },
  ]
  const out = tightenSpeech(clips, words)
  assert.deepEqual(out[0], clips[0])
  // "the" from the lead-in, "road" (second "the" cut), "is closed" ("um" cut),
  // then past the 1.85 s pause "then we turned" to the chosen tail.
  assert.deepEqual(
    out.slice(1).map((c) => [c.inTime, c.outTime]),
    [
      [8, 10.45],
      [10.6, 11.15],
      [11.4, 12.3],
      [13.9, 15.3],
    ],
  )
  assert.deepEqual(
    out.map((c) => c.id),
    ['clip-0', 'clip-1', 'clip-2', 'clip-3', 'clip-4'],
  )
})

test('speech without word timings and action pass through', () => {
  const clips = [{ id: 'clip-0', source: 's.mp4', inTime: 0, outTime: 5, kind: 'speech' }]
  assert.deepEqual(tightenSpeech(clips, []), clips)
})
