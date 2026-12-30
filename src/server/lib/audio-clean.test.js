import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { AUDIO_CLEAN, audioCleanFilter, audioCleanOf, cleanRenderAudio } from './audio-clean.js'

test('an unknown or missing preset reads as off', () => {
  assert.equal(audioCleanOf(undefined), 'off')
  assert.equal(audioCleanOf('nonsense'), 'off')
  assert.equal(audioCleanOf('__proto__'), 'off')
  assert.equal(audioCleanOf('voice'), 'voice')
})

test('off has no filter; every other preset has one ending in the limiter', () => {
  assert.equal(audioCleanFilter('off'), null)
  for (const id of Object.keys(AUDIO_CLEAN).filter((k) => k !== 'off')) {
    const f = audioCleanFilter(id)
    assert.ok(f.includes('loudnorm'), `${id} levels loudness`)
    assert.match(f, /alimiter[^,]*$/, `${id} ends on the limiter`)
  }
})

test('voice denoises and gates; gentle does neither', () => {
  assert.match(audioCleanFilter('voice'), /afftdn.*agate.*acompressor.*loudnorm/)
  assert.doesNotMatch(audioCleanFilter('gentle'), /afftdn|agate/)
})

// A real ffmpeg pass over a synthetic clip: a quiet 220 Hz "voice" burst plus
// steady noise, with a video track so the copy path is exercised.
function sampleClip(dir) {
  const file = path.join(dir, 'render-1.mp4')
  execFileSync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=160x120:r=10:d=4',
    '-f',
    'lavfi',
    '-i',
    'sine=f=220:d=4,volume=0.05',
    '-f',
    'lavfi',
    '-i',
    'anoisesrc=d=4:c=pink:a=0.01',
    '-filter_complex',
    '[1][2]amix=inputs=2:normalize=0[a]',
    '-map',
    '0:v',
    '-map',
    '[a]',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    file,
  ])
  return file
}

function streams(file) {
  return execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', file], {
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
    .sort()
}

function loudness(file) {
  const err = execFileSync(
    'sh',
    ['-c', `ffmpeg -nostats -i "$1" -af ebur128=peak=true -f null - 2>&1 | grep -A16 Summary`, 'sh', file],
    { encoding: 'utf8' },
  )
  return { lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(err)[1]), peak: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(err)[1]) }
}

test('voice cleanup replaces the render in place: video kept, audio levelled, peak under the ceiling', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-audio-clean-'))
  const file = sampleClip(dir)
  const before = loudness(file)
  assert.equal(await cleanRenderAudio(file, 'voice'), true)
  assert.deepEqual(streams(file), ['audio', 'video'])
  const after = loudness(file)
  assert.ok(after.lufs > before.lufs + 6, `quiet source is brought up (${before.lufs} -> ${after.lufs} LUFS)`)
  assert.ok(after.peak < -1, `true peak stays under -1 dBFS (${after.peak})`)
  assert.deepEqual(readdirSync(dir), ['render-1.mp4'], 'no temp file left behind')
})

test('preset off, or a render with no audio track, is left untouched', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-audio-clean-'))
  const file = sampleClip(dir)
  const size = statSync(file).size
  assert.equal(await cleanRenderAudio(file, 'off'), false)
  assert.equal(statSync(file).size, size)

  const silent = path.join(dir, 'render-2.mp4')
  execFileSync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=160x120:r=10:d=1',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    silent,
  ])
  assert.equal(await cleanRenderAudio(silent, 'voice'), false)
})

test('a file ffprobe cannot read is left untouched, with no temp file', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-audio-clean-'))
  const broken = path.join(dir, 'render-4.mp4')
  execFileSync('sh', ['-c', `head -c 3000 "${sampleClip(dir)}" > "${broken}"`])
  const size = statSync(broken).size
  assert.equal(await cleanRenderAudio(broken, 'voice'), false)
  assert.equal(statSync(broken).size, size)
  assert.ok(!readdirSync(dir).some((f) => f.includes('.clean.')), 'temp file removed')
})
