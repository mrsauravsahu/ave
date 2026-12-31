import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkScenes, composition } from './visuals.js'

const lines = [
  { start: 0, end: 1, text: 'hello' },
  { start: 4, end: 9, text: 'three things' },
  { start: 9, end: 12, text: 'that is it' },
]

test('scenes take their times from the lines they name, one at a time', () => {
  const scenes = checkScenes(
    [
      { type: 'title', from: 1, to: 2, text: 'Hello' },
      { type: 'keyword', from: 2, to: 2, text: 'Three' },
    ],
    lines,
    60,
  )
  assert.deepEqual(
    scenes.map((s) => [s.start, s.end]),
    [
      [0, 4],
      [4, 9],
    ],
  )
})

test('a scene the templates cannot draw is dropped', () => {
  const bad = [
    { type: 'chart', from: 1, to: 1, text: 'x' },
    { type: 'keyword', from: 9, to: 9, text: 'x' },
    { type: 'list', from: 1, to: 1, text: 'x', items: ['one'] },
    { type: 'stat', from: 1, to: 1, text: 'x' },
  ]
  assert.deepEqual(checkScenes(bad, lines, 60), [])
})

test('words from the transcript cannot become markup', () => {
  const scenes = checkScenes([{ type: 'keyword', from: 1, to: 1, text: '<script>x</script>' }], lines, 60)
  const html = composition(scenes, { width: 1080, height: 1920, duration: 12 })
  assert.ok(html.includes('&lt;script&gt;'))
  assert.ok(!html.includes('<script>x'))
})
