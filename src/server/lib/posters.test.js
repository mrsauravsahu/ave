import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'child_process'
import { mkdtempSync } from 'fs'
import os from 'os'
import path from 'path'

import { filmAspect, getFilmChunk, parseFilmCrop } from './posters.js'

const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-film-'))
const make = (name, size) => {
  const f = path.join(dir, name)
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    `testsrc=size=${size}:rate=10:duration=6`,
    '-pix_fmt',
    'yuv420p',
    f,
  ])
  return f
}
const dims = (f) =>
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], {
    encoding: 'utf8',
  }).trim()

test('a portrait source keeps its shape in the filmstrip', async () => {
  const f = make('portrait.mp4', '90x160')
  assert.ok(Math.abs(filmAspect(f) - 40 / 72) < 1e-9)
  const strip = await getFilmChunk(f, 0, 1, 5)
  assert.equal(dims(strip), '200,72') // five 40px-wide frames, not five 128px 16:9 crops
})

test('a landscape source keeps its shape, and a fine step decodes a short window', async () => {
  const f = make('wide.mp4', '320x180')
  assert.equal(filmAspect(f), 128 / 72)
  const strip = await getFilmChunk(f, 1, 0.2, 4)
  assert.equal(dims(strip), '512,72')
})

test("a cropped clip's thumbnails are its cropped picture, at the crop's shape", async () => {
  const f = make('cropped.mp4', '320x180')
  // the middle third, full height: 107x180 of a 16:9 frame, a tall narrow strip
  const strip = await getFilmChunk(f, 0, 1, 4, f, { x: 0.33, y: 0, w: 0.34, h: 1 })
  assert.equal(dims(strip), '176,72') // four 44px-wide frames: 72 * 16/9 * 0.34 = 43.5, rounded to an even width
  assert.deepEqual(parseFilmCrop('0.1,0.2,0.5,0.5'), { x: 0.1, y: 0.2, w: 0.5, h: 0.5 })
  assert.equal(parseFilmCrop('0,0,1,1'), null)
  assert.equal(parseFilmCrop('nope'), null)
})
