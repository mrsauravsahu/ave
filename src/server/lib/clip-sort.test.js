import test from 'node:test'
import assert from 'node:assert/strict'
import { sortClips } from './clip-sort.js'

const clips = () => [
  { name: 'old-big', size: 30, modifiedAt: '2026-01-01T00:00:00.000Z' },
  { name: 'new-small', size: 10, modifiedAt: '2026-03-01T00:00:00.000Z' },
  { name: 'mid', size: 20, modifiedAt: '2026-02-01T00:00:00.000Z' },
]
const names = (query) => sortClips(clips(), query).map((c) => c.name)

test('newest first unless asked otherwise', () => {
  assert.deepEqual(names(), ['new-small', 'mid', 'old-big'])
  assert.deepEqual(names({ sort: 'nonsense' }), ['new-small', 'mid', 'old-big'])
  assert.deepEqual(names({ sort: 'toString' }), ['new-small', 'mid', 'old-big'])
})

test('sorts by date or size, either way', () => {
  assert.deepEqual(names({ sort: 'date', order: 'asc' }), ['old-big', 'mid', 'new-small'])
  assert.deepEqual(names({ sort: 'size', order: 'desc' }), ['old-big', 'mid', 'new-small'])
  assert.deepEqual(names({ sort: 'size', order: 'asc' }), ['new-small', 'mid', 'old-big'])
})
