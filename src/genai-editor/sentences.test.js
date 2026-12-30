import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkCuts, dropRestarts, snapToSentences, tidyCuts } from './sentences.js'

// "so I set it up. and then you also need the client to connect you also need
// the client to be able to connect home." — one word per 0.3s, a pause after "up."
const round = (t) => Math.round(t * 1000) / 1000
const text =
  'so I set it up. and then you also need the client to connect you also need the client to be able to connect home.'
const words = text
  .split(' ')
  .map((t, k) => ({ start: k * 0.3 + (k >= 5 ? 1 : 0), end: k * 0.3 + 0.28 + (k >= 5 ? 1 : 0), text: t }))
const at = (w) => words.find((x) => x.text === w)
const W = { 'cam.mp4': words }

test('snaps edges to whole words and runs the end on to the sentence end', () => {
  const c = snapToSentences({ id: 'a', source: 'cam.mp4', inTime: 0.2, outTime: 0.7 }, words)
  assert.equal(c.inTime, at('so').end) // "so" was mostly cut: starts at "I", breath stops at "so"'s end
  assert.equal(c.outTime, round(at('up.').end + 0.25)) // the last word keeps its tail
})

test('leaves the end on a word when the sentence end is too far', () => {
  const c = snapToSentences(
    { id: 'a', source: 'cam.mp4', inTime: at('and').start, outTime: at('then').end - 0.05 },
    words,
  )
  assert.equal(c.outTime, words[words.indexOf(at('then')) + 1].start) // breath stops at the next word
})

test('a cut keeps the tail of its last word, and stays off the next word', () => {
  const w = [
    { start: 0, end: 0.5, text: 'hello' },
    { start: 0.6, end: 1, text: 'there.' },
    { start: 3, end: 3.4, text: 'next' },
  ]
  const c = snapToSentences({ id: 'a', source: 'x.mp4', inTime: 0, outTime: 1 }, w)
  assert.equal(c.inTime, 0)
  assert.equal(c.outTime, 1.25)
  const tight = snapToSentences({ id: 'a', source: 'x.mp4', inTime: 0, outTime: 0.5 }, [
    { start: 0, end: 0.5, text: 'hi.' },
    { start: 0.55, end: 1, text: 'there' },
  ])
  assert.equal(tight.outTime, 0.55) // not into "there"
})

test('runs a long sentence on to its end rather than cutting it mid-thought', () => {
  const w = 'that is large amounts of code that is not really required so'
    .split(' ')
    .map((t, k) => ({ start: k * 0.4, end: k * 0.4 + 0.38, text: t }))
  w[8].text = 'required.'
  const c = snapToSentences({ id: 'a', source: 'x.mp4', inTime: 0, outTime: w[4].end }, w) // ends on "of", 2.2 s from the full stop
  assert.ok(c.outTime >= w[8].end)
})

test('drops a phrase restarted within the clip', () => {
  const first = words.findIndex((w) => w.text === 'you')
  const again = words.findIndex((w, k) => k > first && w.text === 'you')
  const pieces = dropRestarts({ id: 'a', source: 'cam.mp4', inTime: at('and').start, outTime: words.at(-1).end }, words)
  assert.equal(pieces.length, 2)
  assert.equal(pieces[0].outTime, words[first - 1].end)
  assert.equal(pieces[1].inTime, words[again].start)
})

test('moves a mirroring layer with its main clip and keeps the rest in sync', () => {
  const main = { id: 'm', source: 'cam.mp4', inTime: at('and').start, outTime: words.at(-1).end }
  const pip = { ...main, id: 'p', track: 2, assembledInTime: 0, assembledOutTime: main.outTime - main.inTime }
  const screen = {
    id: 's',
    source: 'screen.mp4',
    inTime: 10,
    outTime: 10 + pip.assembledOutTime,
    track: 1,
    assembledInTime: 0,
    assembledOutTime: pip.assembledOutTime,
  }
  const out = tidyCuts([main, pip, screen], W)
  const mains = out.filter((c) => !c.track)
  const pips = out.filter((c) => c.track === 2)
  const s = out.find((c) => c.id === 's')
  assert.equal(mains.length, 2)
  assert.deepEqual(
    pips.map((p) => [p.inTime, p.outTime]),
    mains.map((m) => [m.inTime, m.outTime]),
  )
  const total = mains.reduce((n, m) => n + m.outTime - m.inTime, 0)
  assert.ok(Math.abs(s.assembledOutTime - total) < 0.01)
  assert.ok(Math.abs(pips.at(-1).assembledOutTime - total) < 0.01)
})

test('check_cuts flags a clipped word and a mid-sentence end', () => {
  const [r] = checkCuts([{ id: 'a', source: 'cam.mp4', inTime: 0, outTime: at('set').start + 0.2 }], W)
  assert.ok(r.issues.some((i) => i.startsWith('cuts into the last word')))
  assert.ok(r.issues.includes('ends mid-sentence'))
})
