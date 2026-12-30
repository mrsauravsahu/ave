import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { normalizeRotation, rotatableFiles, rotationOf, setClipRotation } from './clip-edits.js'

test('any angle lands on a quarter turn', () => {
  assert.equal(normalizeRotation(0), 0)
  assert.equal(normalizeRotation(90), 90)
  assert.equal(normalizeRotation(-90), 270)
  assert.equal(normalizeRotation(450), 90)
  assert.equal(normalizeRotation('nonsense'), 0)
})

// A real remux, because the whole point is what the file carries afterwards.
test('a turn writes the display matrix of the clip and its proxy, without re-encoding', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ave-rotate-'))
  const master = path.join(dir, 'master.mp4')
  const proxy = path.join(dir, 'proxy.mp4')
  execFileSync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=320x180:d=1:r=30',
    '-pix_fmt',
    'yuv420p',
    master,
  ])
  execFileSync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=320x180:d=1:r=30',
    '-pix_fmt',
    'yuv420p',
    proxy,
  ])
  const before = statSync(master).size

  assert.deepEqual(
    rotatableFiles(dir).map((f) => path.basename(f)),
    ['master.mp4', 'proxy.mp4'],
  )
  assert.equal(rotationOf(master), 0)

  assert.equal(setClipRotation(dir, 90), 90)
  assert.equal(rotationOf(master), 90, 'the clip itself is turned')
  assert.equal(rotationOf(proxy), 90, 'and so is the proxy it is scrubbed by')
  // A remux copies the stream, so the file is the same size give or take its header.
  assert.ok(Math.abs(statSync(master).size - before) < before * 0.1, 'no re-encode')

  // The angle is absolute, not a nudge, and turning back leaves nothing behind.
  assert.equal(setClipRotation(dir, 90), 90)
  assert.equal(rotationOf(master), 90)
  assert.equal(setClipRotation(dir, 0), 0)
  assert.equal(rotationOf(master), 0)
  assert.deepEqual(readdirSync(dir).sort(), ['master.mp4', 'proxy.mp4'], 'no temp file left over')
  assert.ok(existsSync(master))

  rmSync(dir, { recursive: true, force: true })
})
