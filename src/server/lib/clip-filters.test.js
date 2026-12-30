import test from 'node:test'
import assert from 'node:assert/strict'
import { clipEffects, clipFiltersMlt, normalizeFilters } from './clip-filters.js'

test('blur and outline are cleaned and become filters on the clip', () => {
  assert.deepEqual(
    normalizeFilters([
      { type: 'blur', strength: 500 },
      { type: 'outline', width: 8, color: 'bad' },
    ]),
    [
      { id: 'filter-0', type: 'blur', strength: 100 },
      { id: 'filter-1', type: 'outline', width: 8, color: 'ff3b30' },
    ],
  )
  assert.deepEqual(normalizeFilters([{ type: 'blur' }, { type: 'outline', width: 0 }]), [])
  const mlt = clipFiltersMlt([
    { type: 'blur', strength: 30 },
    { type: 'outline', width: 6, color: 'FFFFFF' },
  ]).join('\n')
  assert.match(mlt, /avfilter\.gblur[\s\S]*av\.sigma">30</)
  assert.match(mlt, /avfilter\.drawbox[\s\S]*av\.t">6<[\s\S]*0xffffff/)
  assert.deepEqual(clipEffects([{ type: 'crop', aspectRatio: '1:1' }]), { blur: undefined, outline: undefined })
})
