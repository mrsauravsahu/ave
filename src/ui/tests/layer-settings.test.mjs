import test from 'node:test'
import assert from 'node:assert/strict'
import { copySetting, settingTargets } from '../src/lib/layer-settings.ts'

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

test('scale gives each clip the same width and keeps its own shape and centre', () => {
  const wide = { id: 'a', layout: { x: 0, y: 20, width: 60, height: 20 } }
  const tall = { id: 'b', layout: { x: 30, y: 10, width: 30, height: 40 } }
  const scaled = copySetting(wide, tall, 'scale', layoutOf)
  assert.deepEqual(scaled.layout, { x: 15, y: -10, width: 60, height: 80 })
  const left = (from, to) => settingTargets([from, to], from, 'scale', layoutOf).targets.length
  assert.equal(left(wide, tall), 1)
  assert.equal(left(wide, scaled), 0, 'same scale, another shape')
  // Too tall to get as wide as the other: it stops at the limit and is then done.
  const big = { id: 'c', layout: { x: 0, y: 0, width: 300, height: 100 } }
  const thin = { id: 'd', layout: { x: 45, y: 0, width: 10, height: 100 } }
  assert.equal(left(big, copySetting(big, thin, 'scale', layoutOf)), 0)
})
