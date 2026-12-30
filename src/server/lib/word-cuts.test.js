import test from 'node:test'
import assert from 'node:assert/strict'
import { wordsFromEntries, sentencesOf, planCuts, composeCuts, groupCaptions, findPhrase } from './word-cuts.js'

// "Oh that is so close, holy shit. Uh I see these drivers." at 0.4s a word.
const SAY = ['Oh', 'that', 'is', 'so', 'close,', 'holy', 'shit.', 'Uh', 'I', 'see', 'these', 'drivers.']
const words = wordsFromEntries(SAY.map((text, k) => ({ start: 10 + k * 0.4, end: 10 + k * 0.4 + 0.3, text })))

test('sentencesOf ends a sentence on a full stop', () => {
  assert.deepEqual(
    sentencesOf(words).map((s) => [s.from, s.to]),
    [
      [0, 6],
      [7, 11],
    ],
  )
})

test('sentencesOf also ends a sentence at a long pause', () => {
  const ws = wordsFromEntries([
    { start: 0, end: 0.3, text: 'wait' },
    { start: 2, end: 2.3, text: 'what' },
  ])
  assert.equal(sentencesOf(ws).length, 2)
})

test('planCuts widens a rough range to the whole sentence', () => {
  const { clips } = planCuts(words, { inTime: 11, outTime: 11.5, dropProfanity: false })
  assert.equal(clips.length, 1)
  assert.equal(clips[0].text, 'Oh that is so close, holy shit.')
  assert.ok(clips[0].inTime <= 10 && clips[0].outTime >= 12.7)
})

test('planCuts cuts profanity and fillers out of the middle', () => {
  const { clips, dropped } = planCuts(words, { inTime: 10, outTime: 14.7 })
  assert.deepEqual(
    clips.map((c) => c.text),
    ['Oh that is so close,', 'I see these drivers.'],
  )
  assert.deepEqual(
    dropped.map((d) => [d.text, d.reason]),
    [
      ['holy', 'profanity'],
      ['shit.', 'profanity'],
      ['Uh', 'filler'],
    ],
    'holy goes with it',
  )
  // The first clip stops before "shit" starts, so not a syllable of it plays.
  assert.ok(clips[0].outTime <= words[6].start + 1e-3)
  assert.ok(clips[1].inTime >= words[7].end - 1e-3)
})

test('snap: word keeps only the words inside the range', () => {
  const { clips } = planCuts(words, { inTime: 13.5, outTime: 14.7, snap: 'word' })
  assert.equal(clips[0].text, 'see these drivers.')
})

test('composeCuts builds a sentence from phrases in the order picked', () => {
  const { clips, missing } = composeCuts(words, [
    { say: 'I see these drivers' },
    { say: 'that is so close' },
    { say: 'not said' },
  ])
  assert.deepEqual(
    clips.map((c) => c.text),
    ['I see these drivers.', 'that is so close,'],
  )
  assert.deepEqual(missing, ['not said'])
  assert.equal(findPhrase(words, 'SO CLOSE'), 3)
})

test('groupCaptions joins words into phrase lines that end on a sentence', () => {
  const lines = groupCaptions(
    words.map(({ start, end, text }) => ({ start, end, text })),
    { maxChars: 40 },
  )
  assert.deepEqual(
    lines.map((l) => l.text),
    ['Oh that is so close, holy shit.', 'Uh I see these drivers.'],
  )
  assert.equal(lines[0].end, lines[1].start, 'held until the next line, no blink')
})

test('groupCaptions breaks a long sentence at maxChars', () => {
  const lines = groupCaptions(
    words.slice(0, 7).map(({ start, end, text }) => ({ start, end, text })),
    { maxChars: 16 },
  )
  assert.ok(lines.length > 1 && lines.every((l) => l.text.length <= 16))
})

test('groupCaptions breaks a line at a cut even without a full stop', () => {
  const lines = groupCaptions([
    { start: 0, end: 0.3, text: 'so', clip: 0 },
    { start: 0.3, end: 0.6, text: 'close', clip: 0 },
    { start: 0.7, end: 1, text: 'That', clip: 1 },
    { start: 1, end: 1, text: 'the', clip: 1 },
  ])
  assert.deepEqual(
    lines.map((l) => l.text),
    ['so close', 'That the'],
  )
})

test('planCuts keeps the action before a reaction when the range starts early', () => {
  // The near miss is at 6-9 s, the rider only speaks at 10 s.
  const { clips } = planCuts(words, { inTime: 6, outTime: 12.7, dropProfanity: false })
  assert.equal(clips[0].inTime, 6)
  assert.match(clips[0].text, /^Oh that/)
})

test('lead adds footage before the first word but stops at an earlier word', () => {
  const { clips } = planCuts(words, { inTime: 13.55, outTime: 14.7, snap: 'word', lead: 3 })
  assert.equal(clips[0].text, 'see these drivers.')
  assert.ok(Math.abs(clips[0].inTime - words[8].end) < 1e-3, "starts right after 'I', not inside it")
})

test('a larger maxGap keeps the action between two sentences', () => {
  const ws = wordsFromEntries([
    { start: 0, end: 0.5, text: "Don't." },
    { start: 3, end: 3.5, text: 'Scary.' },
  ])
  assert.equal(planCuts(ws, { inTime: 0, outTime: 4 }).clips.length, 2)
  assert.equal(planCuts(ws, { inTime: 0, outTime: 4, maxGap: 3 }).clips.length, 1)
})

test("the last word of a clip keeps its tail (whisper's word ends run early)", async () => {
  const { planCuts } = await import('./word-cuts.js')
  const w = [
    { i: 0, start: 0, end: 0.4, text: 'that' },
    { i: 1, start: 0.45, end: 1, text: 'works.' },
    { i: 2, start: 3, end: 3.3, text: 'Next' },
  ]
  const { clips } = planCuts(w, { inTime: 0, outTime: 1, snap: 'word' })
  assert.equal(clips.at(-1).outTime, 1.25)
})
