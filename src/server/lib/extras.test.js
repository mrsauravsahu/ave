import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'fs'
import os from 'os'
import path from 'path'

import { extraKind, listExtras, resolveExtra } from './extras.js'

const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-extras-'))
writeFileSync(path.join(dir, 'Cat flashbang.mp4'), 'v')
writeFileSync(path.join(dir, 'woosh.m4a'), 'a')
writeFileSync(path.join(dir, 'notes.txt'), 't')
writeFileSync(path.join(dir, '.hidden.mp3'), 'h')
mkdirSync(path.join(dir, 'a-subdir'))
writeFileSync(path.join(dir, 'a-subdir', 'master.mp4'), 'v')

test('extraKind tells video from audio and ignores the rest', () => {
  assert.equal(extraKind('a.MP4'), 'video')
  assert.equal(extraKind('a.mp3'), 'audio')
  assert.equal(extraKind('a.txt'), null)
})

test('listExtras returns loose media only, never sub-dirs', () => {
  assert.deepEqual(
    listExtras(dir).map((e) => [e.file, e.kind]),
    [
      ['Cat flashbang.mp4', 'video'],
      ['woosh.m4a', 'audio'],
    ],
  )
  assert.deepEqual(listExtras(path.join(dir, 'missing')), [])
})

test('resolveExtra takes a bare name and refuses paths', () => {
  assert.equal(resolveExtra(dir, 'woosh.m4a'), path.join(dir, 'woosh.m4a'))
  assert.equal(resolveExtra(dir, '../woosh.m4a'), null)
  assert.equal(resolveExtra(dir, 'a-subdir/master.mp4'), null)
  assert.equal(resolveExtra(dir, 'notes.txt'), null)
  assert.equal(resolveExtra(dir, 'gone.mp3'), null)
})

import { execFileSync } from 'child_process'
import { probeMedia } from './extras.js'

test('probeMedia reads length and size, and zero size for audio', () => {
  const v = path.join(dir, 'probe.mp4')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=red:s=160x90:d=1:r=10',
    '-pix_fmt',
    'yuv420p',
    v,
  ])
  const got = probeMedia(v)
  assert.equal(got.width, 160)
  assert.equal(got.height, 90)
  assert.ok(Math.abs(got.duration - 1) < 0.2)
  const a = path.join(dir, 'probe.m4a')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=1', a])
  assert.equal(probeMedia(a).width, 0)
  assert.ok(probeMedia(a).duration > 0.8)
  assert.deepEqual(probeMedia(path.join(dir, 'notes.txt')), { duration: 0, width: 0, height: 0 })
})
