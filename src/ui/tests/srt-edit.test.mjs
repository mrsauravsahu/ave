import test from 'node:test'
import assert from 'node:assert/strict'
import {
  repairTimes,
  srtBlocks,
  buildSrt,
  srtProblems,
  findInSrt,
  replaceInSrt,
  replaceText,
  movedKeys,
  timelineSrt,
} from '../src/lib/srt-edit.ts'

const DOC = buildSrt(
  ['You', 'use', 'gen', 'ai,', 'then', 'Genii', '100', 'generation'].map((text, i) => ({
    start: i,
    end: i + 0.5,
    text,
  })),
)
const swap = (q, to, opts) => {
  const b = srtBlocks(DOC)
  return replaceInSrt(b, findInSrt(b, q, opts), to)
}
const texts = (bs) => bs.map((b) => b.text).join('|')

test('a document reads and writes back the same, numbers said aloud included', () => {
  const b = srtBlocks(DOC)
  assert.equal(b.length, 8)
  assert.equal(b[6].text, '100')
  assert.deepEqual([b[1].start, b[1].end], [1, 1.5])
  assert.equal(DOC.slice(b[5].textFrom, b[5].textTo), 'Genii')
  assert.equal(buildSrt(b), DOC)
})

test('find reads across blocks, whole words and any case unless told otherwise', () => {
  const b = srtBlocks(DOC)
  const [m] = findInSrt(b, 'GEN ai')
  assert.deepEqual([m.first, m.last], [2, 3])
  assert.equal(findInSrt(b, 'gen').length, 1)
  assert.equal(findInSrt(b, 'gen', { wholeWord: false }).length, 3)
  assert.equal(findInSrt(b, 'genii', { matchCase: true }).length, 0)
  assert.equal(findInSrt(b, '  ').length, 0)
  assert.equal(findInSrt(b, 'a.i').length, 0, 'typed characters are only themselves')
})

test('two words become one block over both times, punctuation kept', () => {
  const r = swap('gen ai', 'GenAI')
  assert.equal(texts(r), 'You|use|GenAI,|then|Genii|100|generation')
  assert.deepEqual([r[2].start, r[2].end], [2, 3.5])
})

test('as many words keep their own times; one block takes any number; empty removes', () => {
  const two = swap('gen ai', 'Gen AI')
  assert.equal(texts(two), 'You|use|Gen|AI,|then|Genii|100|generation')
  assert.deepEqual([two[3].start, two[3].end], [3, 3.5])
  assert.equal(texts(swap('genii', 'Gen AI')), 'You|use|gen|ai,|then|Gen AI|100|generation')
  assert.equal(texts(swap('then genii', '')), 'You|use|gen|ai,|100|generation')
  assert.equal(replaceText('so Genii is', 'genii', '$& AI'), 'so $& AI is')
})

test('problems name the line', () => {
  assert.deepEqual(srtProblems(DOC), [])
  assert.deepEqual(
    srtProblems('1\n00:00:02,000 --> 00:00:01,000\na\n\n2\n00:00:x --> 3\nb\n\nlost words\n').map((p) => p.line),
    [2, 6, 9],
  )
})

test("an edit's keys follow a line whose time moved, and only then", () => {
  const at = (...s) => s.map((start) => ({ start }))
  assert.deepEqual([...movedKeys(at(1, 2, 3), at(1, 2.2, 3))], [['2000', '2200']])
  assert.equal(movedKeys(at(1, 2, 3), at(1, 3)).size, 0)
  assert.equal(movedKeys(at(1, 2, 3), at(1, 2, 3)).size, 0)
  assert.deepEqual([...movedKeys(at(1, 2), at(1, 2.5))], [['2000', '2500']])
})

test('a word written a second late goes back, and nothing else moves', () => {
  const b = [
    { start: 116.739, end: 117.999 },
    { start: 117.999, end: 117.299 },
    { start: 117.299, end: 118.359 },
  ]
  assert.deepEqual(repairTimes(b), [{ start: 116.739, end: 117 }, { start: 117, end: 117.299 }, b[2]])
  const wrong = [{ start: 5.5, end: 5 }]
  assert.deepEqual(repairTimes(wrong), wrong)
})

test('the timeline as .srt is timed from In, in order, with lines cut at In and Out', () => {
  const at = (startAssembled, endAssembled, text) => ({ startAssembled, endAssembled, text })
  const lines = [at(3, 5, 'late'), at(0, 0.9, 'before'), at(0.5, 1.5, 'across'), at(5, 6, 'after')]
  assert.equal(
    timelineSrt(lines, 1, 4),
    '1\n00:00:00,000 --> 00:00:00,500\nacross\n\n2\n00:00:02,000 --> 00:00:03,000\nlate\n',
  )
  // An overlay before 0:00 makes the video start earlier, so the words come later in it.
  assert.equal(timelineSrt([at(0, 1, 'x')], -2, 4), '1\n00:00:02,000 --> 00:00:03,000\nx\n')
  assert.equal(timelineSrt([], 0, 4), '')
})
