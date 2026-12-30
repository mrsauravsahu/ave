import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { copyName, maxSeconds, readRequest, readSelection } from './track-request.js'
import { isTrackedCopy } from './tracked-blur.js'

const box = { t: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }
const body = { source: 'ride.mp4', start: 0, end: 10, seeds: [box] }

function publicDir(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-tracks-'))
  writeFileSync(path.join(dir, 'ride.mp4'), '')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('fills in the blur and shape of a request', (t) => {
  assert.deepEqual(readRequest(body, publicDir(t)), { ...body, blur: 30, shape: 'rect' })
})

test('refuses a stretch over the cap, naming the setting', (t) => {
  t.after(() => delete process.env.AVE_TRACK_MAX_SECONDS)
  process.env.AVE_TRACK_MAX_SECONDS = '45'
  const { error } = readRequest({ ...body, end: 46 }, publicDir(t))
  assert.match(error, /45 s \(AVE_TRACK_MAX_SECONDS\)/)
})

test('the cap without a setting follows what the machine can take', () => {
  assert.ok([30, 300].includes(maxSeconds()))
})

test('refuses a source outside the project, a missing one and a box outside the stretch', (t) => {
  const dir = publicDir(t)
  for (const bad of [
    { source: '../ride.mp4' },
    { source: 'gone.mp4' },
    { seeds: [] },
    { seeds: [{ ...box, t: 11 }] },
    { seeds: [{ ...box, x: 2 }] },
    { start: 5, end: 5 },
  ])
    assert.ok(readRequest({ ...body, ...bad }, dir).error, JSON.stringify(bad))
})

test('names a copy of a copy after the footage', () => {
  const first = copyName({ ...body }, 1)
  const second = copyName({ ...body, source: first }, 2)
  assert.ok(isTrackedCopy(first))
  assert.match(second, /^ride\.tracked-[0-9a-f]{8}\.mp4$/)
  assert.notEqual(first, second)
})

test('a seed with an outline takes its box from the outline', (t) => {
  const outline = [
    [
      [0.2, 0.3],
      [0.6, 0.3],
      [0.4, 0.7],
    ],
  ]
  const { seeds, shape } = readRequest({ ...body, shape: 'outline', seeds: [{ t: 1, outline }] }, publicDir(t))
  assert.equal(shape, 'outline')
  assert.equal(seeds[0].x, 0.2)
  assert.ok(Math.abs(seeds[0].w - 0.4) < 1e-9 && Math.abs(seeds[0].h - 0.4) < 1e-9)
  assert.ok(readRequest({ ...body, seeds: [{ t: 1, outline: [[[2, 0]]] }] }, publicDir(t)).error)
})

test('reads one selection step, a tap or a circle but not both', (t) => {
  const dir = publicDir(t)
  const loop = Array.from({ length: 1000 }, (_, i) => [i / 1000, 0.5])
  assert.deepEqual(readSelection({ source: 'ride.mp4', t: 1, point: [0.5, 0.5] }, dir), {
    source: 'ride.mp4',
    t: 1,
    add: true,
    outline: [],
    point: [0.5, 0.5],
  })
  assert.ok(readSelection({ source: 'ride.mp4', t: 1, add: false, loop }, dir).loop.length <= 400)
  for (const bad of [{}, { point: [2, 0] }, { point: [0, 0], loop }, { point: [0, 0], t: -1 }])
    assert.ok(readSelection({ source: 'ride.mp4', t: 1, ...bad }, dir).error, JSON.stringify(bad).slice(0, 80))
})
