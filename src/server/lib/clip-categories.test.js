import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  CATEGORIES,
  MIN_CONFIDENCE,
  SCENE_TAGS,
  categorySummary,
  matchesCategory,
  needsSecondStill,
  normalizeCategory,
  normalizeConfidence,
  parseCategoryAnswer,
  secondStillAt,
} from './clip-categories.js'

test("the category set is the planner's scene tags plus talking-head and screen", async () => {
  const { TAGS } = await import('../../genai-editor/scenes.js')
  assert.deepEqual(SCENE_TAGS, TAGS)
  for (const t of TAGS) assert.ok(CATEGORIES.includes(t), t)
  assert.ok(CATEGORIES.includes('talking-head'))
  assert.ok(CATEGORIES.includes('screen'))
  assert.equal(CATEGORIES.at(-1), 'other')
})

test('normalizeCategory maps spellings and aliases onto the set', () => {
  assert.equal(normalizeCategory('Ride'), 'ride')
  assert.equal(normalizeCategory(' talking head '), 'talking-head')
  assert.equal(normalizeCategory('talking_head'), 'talking-head')
  assert.equal(normalizeCategory('Screen Recording'), 'screen')
  assert.equal(normalizeCategory('cafe'), 'coffee')
  assert.equal(normalizeCategory('spaceship'), null)
  assert.equal(normalizeCategory(''), null)
  assert.equal(normalizeCategory(3), null)
})

test('normalizeConfidence reads numbers, percentages and words', () => {
  assert.equal(normalizeConfidence(0.8), 0.8)
  assert.equal(normalizeConfidence(85), 0.85)
  assert.equal(normalizeConfidence('70%'), 0.7)
  assert.equal(normalizeConfidence('high'), 0.9)
  assert.equal(normalizeConfidence(-2), 0)
  assert.equal(normalizeConfidence('sure'), null)
})

test('parseCategoryAnswer: a full answer', () => {
  assert.deepEqual(
    parseCategoryAnswer({
      primary: 'ride',
      secondary: 'scenery',
      confidence: 0.9,
      description: '  Riding\n through hills  ',
    }),
    { primary: 'ride', secondary: 'scenery', confidence: 0.9, description: 'Riding through hills' },
  )
})

test('parseCategoryAnswer: drops a secondary equal to the primary, or other', () => {
  assert.equal(
    parseCategoryAnswer({ primary: 'food', secondary: 'food', confidence: 1, description: '' }).secondary,
    null,
  )
  assert.equal(
    parseCategoryAnswer({ primary: 'food', secondary: 'other', confidence: 1, description: '' }).secondary,
    null,
  )
  assert.equal(parseCategoryAnswer({ primary: 'food', secondary: '', confidence: 1, description: '' }).secondary, null)
})

test('parseCategoryAnswer: an unknown primary is other with a low confidence', () => {
  const r = parseCategoryAnswer({ primary: 'spaceship', confidence: 0.95, description: 'x' })
  assert.equal(r.primary, 'other')
  assert.ok(r.confidence < MIN_CONFIDENCE)
})

test('parseCategoryAnswer: nothing usable is null; a missing confidence is middling', () => {
  assert.equal(parseCategoryAnswer(null), null)
  assert.equal(parseCategoryAnswer({ description: 'no category' }), null)
  assert.equal(parseCategoryAnswer({ category: 'coffee', description: '' }).confidence, 0.5)
})

const good = { primary: 'ride', secondary: null, confidence: 0.9, description: '' }
const sharp = { luma: 110, edges: 9 }

test('needsSecondStill: a confident answer off a good poster of a short clip is enough', () => {
  assert.deepEqual(needsSecondStill({ answer: good, stats: sharp, duration: 30 }), { needed: false, reasons: [] })
})

test('needsSecondStill: low confidence, other, or no answer', () => {
  assert.ok(needsSecondStill({ answer: { ...good, confidence: 0.4 }, stats: sharp, duration: 30 }).needed)
  assert.match(
    needsSecondStill({ answer: { ...good, primary: 'other' }, stats: sharp, duration: 30 }).reasons[0],
    /other/,
  )
  assert.match(needsSecondStill({ answer: null, stats: sharp, duration: 30 }).reasons[0], /no usable answer/)
})

test('needsSecondStill: a dark, blown-out or flat poster', () => {
  assert.match(needsSecondStill({ answer: good, stats: { luma: 10, edges: 9 }, duration: 30 }).reasons.join(), /dark/)
  assert.match(needsSecondStill({ answer: good, stats: { luma: 250, edges: 9 }, duration: 30 }).reasons.join(), /blown/)
  assert.match(
    needsSecondStill({ answer: good, stats: { luma: 120, edges: 0.2 }, duration: 30 }).reasons.join(),
    /blurred or flat/,
  )
})

test('needsSecondStill: the opening frame of a long clip is not trusted alone', () => {
  const r = needsSecondStill({ answer: good, stats: sharp, duration: 741 })
  assert.equal(r.needed, true)
  assert.match(r.reasons[0], /first frame of a 741s clip/)
})

test('needsSecondStill: unmeasured stats and duration only judge the answer', () => {
  assert.equal(needsSecondStill({ answer: good, stats: null, duration: null }).needed, false)
})

test('secondStillAt is 40% in, and 1s when the length is unknown', () => {
  assert.equal(secondStillAt(100), 40)
  assert.equal(secondStillAt(741.3), 296.5)
  assert.equal(secondStillAt(null), 1)
})

test('categorySummary reads the sidecar; matchesCategory filters on primary or secondary', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ave-cat-test-'))
  try {
    assert.equal(categorySummary(dir), null)
    writeFileSync(
      path.join(dir, 'categories.json'),
      JSON.stringify({ primary: 'ride', secondary: 'scenery', description: 'd', model: 'm' }),
    )
    const s = categorySummary(dir)
    assert.deepEqual(s, { primary: 'ride', secondary: 'scenery', description: 'd' })
    assert.ok(matchesCategory(s, 'ride'))
    assert.ok(matchesCategory(s, 'scenery'))
    assert.ok(!matchesCategory(s, 'food'))
    assert.ok(matchesCategory(s, ''))
    assert.ok(matchesCategory(null, 'none'))
    assert.ok(!matchesCategory(s, 'none'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
