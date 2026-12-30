import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync } from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'
import { isWebmContainer, ensureRealMp4, asMp4Name } from './video.js'

function sampleVideo(container, outPath) {
  const size = container === 'webm' ? '320x240' : '320x240'
  execFileSync(
    'ffmpeg',
    [
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=1:size=320x240:rate=30',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=1000:duration=1',
      '-y',
      ...(container === 'webm' ? ['-c:v', 'libvpx-vp9', '-c:a', 'libopus'] : ['-c:v', 'libx264', '-c:a', 'aac']),
      outPath,
    ],
    { stdio: 'ignore' },
  )
}

test('detects webm/matroska even when named .mp4', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-video-'))
  const webm = path.join(dir, 'fake.mp4')
  sampleVideo('webm', `${webm}.webm`)
  execFileSync('mv', [`${webm}.webm`, webm])
  assert.equal(isWebmContainer(webm), true)
})

test('does not flag real mp4 as webm', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-video-'))
  const mp4 = path.join(dir, 'real.mp4')
  sampleVideo('mp4', mp4)
  assert.equal(isWebmContainer(mp4), false)
})

test('ensureRealMp4 produces a real mp4 and removes the webm', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-video-'))
  const webm = path.join(dir, 'upload.webm')
  sampleVideo('webm', webm)
  const converted = await ensureRealMp4(webm)
  assert.equal(path.extname(converted), '.mp4')
  assert.equal(existsSync(webm), false)
  assert.equal(isWebmContainer(converted), false)
})

test('asMp4Name replaces any extension with .mp4', () => {
  assert.equal(asMp4Name('clip.webm'), 'clip.mp4')
  assert.equal(asMp4Name('clip.mkv'), 'clip.mp4')
})
