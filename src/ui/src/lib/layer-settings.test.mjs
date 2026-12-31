import test from 'node:test'
import assert from 'node:assert/strict'
import { copySetting, settingTargets } from './layer-settings.ts'

const FULL = { x: 0, y: 0, width: 100, height: 100 }
const layoutOf = (c) => c.layout ?? FULL
const crop = { type: 'crop', aspectRatio: '1:1', stretch: false, offsetX: 0.5, offsetY: 0 }
const lut = { type: 'lut', lut: 'a.cube' }
const blur = { type: 'blur', strength: 30 }

test('each setting copies only itself', () => {
  const from = {
    id: 'a',
    layout: { x: 10, y: 20, width: 40, height: 40 },
    rotate: 15,
    zoom: { scale: 2, x: 0, y: 0 },
    filters: [crop, blur],
  }
  const to = { id: 'b', layout: { x: 0, y: 0, width: 60, height: 60 }, rotate: 5, filters: [lut] }
  const copy = (s) => copySetting(from, to, s, layoutOf)
  assert.deepEqual(copy('rotation'), { ...to, rotate: 15 })
  assert.deepEqual(copy('zoom'), { ...to, zoom: from.zoom })
  // About its own centre (30, 30); then its own size at the other's centre (30, 40).
  assert.deepEqual(copy('scale'), { ...to, layout: { x: 10, y: 10, width: 40, height: 40 } })
  assert.deepEqual(copy('position'), { ...to, layout: { x: 0, y: 10, width: 60, height: 60 } })
  assert.deepEqual(copy('crop').filters, [lut, crop])
  assert.deepEqual(copy('effects').filters, [lut, blur])
  assert.equal(copySetting({ id: 'c' }, { id: 'd', filters: [crop] }, 'crop', layoutOf).filters, undefined)
})

test('it counts the clips on the layer that differ, and those with a value of their own', () => {
  const clips = [
    { id: 'a', rotate: 90 },
    { id: 'b' },
    { id: 'c', rotate: 10 },
    { id: 'd', track: 0, rotate: 90 },
    { id: 'e', track: 1, rotate: 10 },
  ]
  const r = settingTargets(clips, clips[0], 'rotation', layoutOf)
  assert.deepEqual([r.targets.map((c) => c.id), r.own], [['b', 'c'], 1])
  // A crop the server has read back has an id and its defaults filled in.
  const read = { type: 'crop', aspectRatio: '1:1' }
  const same = [
    { id: 'a', filters: [read] },
    { id: 'b', filters: [{ id: 'filter-0', ...read, stretch: false, offsetX: 0, offsetY: 0 }] },
  ]
  assert.equal(settingTargets(same, same[0], 'crop', layoutOf).targets.length, 0)
})
