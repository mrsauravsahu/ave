import test from 'node:test'
import assert from 'node:assert/strict'
import { clearClipGrades, gradedClips, mapLayerGrades, withLayerGrade } from '../src/lib/layer-grade.ts'
import { withLayerGrade as onServer } from '../../server/lib/layer-grade.js'

const lut = { type: 'lut', lut: 'basics/warm.cube' }
const color = { type: 'color', exposure: 20 }
const crop = { type: 'crop', aspectRatio: '1:1' }
const blur = { type: 'blur', strength: 10 }

test('a layer grades its clips, unless a clip has a grade of its own', () => {
  const grades = { 0: [lut, color] }
  const cases = [
    [{ id: 'a' }, [lut, color]],
    [{ id: 'b', track: 0, filters: [crop] }, [crop, lut, color]],
    [{ id: 'c', filters: [color] }, [color]],
    [{ id: 'd', track: 1 }, undefined],
  ]
  for (const [clip, filters] of cases) {
    assert.deepEqual(withLayerGrade(clip, grades).filters, filters)
    assert.deepEqual(onServer(clip, grades), withLayerGrade(clip, grades))
  }
  assert.deepEqual(onServer({ id: 'a' }, undefined), { id: 'a' })
})

test('clearing a layer takes only the grades of its own clips', () => {
  const clips = [
    { id: 'a', filters: [lut] },
    { id: 'b', filters: [crop, color, blur] },
    { id: 'c', filters: [crop] },
    { id: 'd', track: 1, filters: [lut] },
  ]
  assert.deepEqual(
    gradedClips(clips, 0).map((c) => c.id),
    ['a', 'b'],
  )
  assert.deepEqual(
    clearClipGrades(clips, 0).map((c) => c.filters),
    [undefined, [crop, blur], [crop], [lut]],
  )
})

test('a grade follows its layer and goes with it', () => {
  assert.deepEqual(
    mapLayerGrades({ 0: [lut], 1: [color], 2: [lut, color] }, (t) => (t === 1 ? null : t > 1 ? t - 1 : t)),
    { 0: [lut], 1: [lut, color] },
  )
})
