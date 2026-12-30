// Speech audio cleanup for a render: rumble filter, background-noise reduction,
// noise gate, compressor, loudness and a true-peak limiter, in one ffmpeg pass.
//
// It runs after melt, on the finished render-<id>.mp4, because melt's avformat
// consumer has no audio-filter hook. The video stream is copied, so the pass
// costs seconds, not a re-render. The setting is per project (like the aspect
// ratio): settings.audioClean, one of the keys of AUDIO_CLEAN below.
//
// The numbers are standard speech defaults, not tuned on ave footage yet. They
// live in one place (STAGE / CHAINS) so tuning is a one-line change.
//
// Why ffmpeg filters and not sox: the whole chain is one filtergraph, with no
// extract / process / remux round trip, and the server already depends on
// ffmpeg. sox's noise reduction also wants a noise-only profile to learn from.

import { spawn } from 'node:child_process'
import { renameSync, rmSync } from 'node:fs'
import path from 'node:path'

/** Presets a project can choose, in UI order. `off` is the default. */
export const AUDIO_CLEAN = {
  off: { label: 'Off' },
  voice: { label: 'Voice: remove noise, gate, compress, level' },
  gentle: { label: 'Gentle: compress and level only' },
}

export function audioCleanOf(v) {
  return typeof v === 'string' && Object.hasOwn(AUDIO_CLEAN, v) ? v : 'off'
}

// Stages, named so a preset reads as a list of what it does.
const STAGE = {
  // Under 80 Hz is rumble and handling noise, not voice.
  rumble: 'highpass=f=80',
  // FFT denoise: nr = reduction in dB, nf = assumed noise floor in dB. tn=1
  // keeps tracking the noise floor, so a changing hum is followed.
  denoise: 'afftdn=nr=12:nf=-35:tn=1',
  // Closes the gaps between words: below -40 dB (0.01) the signal is cut 2:1,
  // with a slow release so word tails are not clipped.
  gate: 'agate=threshold=0.01:ratio=2:attack=10:release=300',
  // 3:1 from -18 dB, with makeup, evens out loud and quiet phrases.
  compress: 'acompressor=threshold=-18dB:ratio=3:attack=15:release=250:makeup=3',
  // -16 LUFS is the usual speech target for short-form video.
  loudness: 'loudnorm=I=-16:TP=-2:LRA=9',
  // loudnorm works at 192 kHz inside; bring it back to 48 kHz before limiting.
  // Limit at -1.5 dBFS (0.84), under loudnorm's -2 TP: the AAC encode that
  // follows overshoots a hotter ceiling (openshorts saw loudnorm then
  // alimiter at 0.9+ still clip after encoding).
  limit: 'aresample=48000,alimiter=limit=0.84:level=disabled',
}

const CHAINS = {
  voice: ['rumble', 'denoise', 'gate', 'compress', 'loudness', 'limit'],
  gentle: ['rumble', 'compress', 'loudness', 'limit'],
}

/** The ffmpeg `-af` chain for a preset, or null for off / unknown. */
export function audioCleanFilter(preset) {
  const stages = CHAINS[audioCleanOf(preset)]
  return stages ? stages.map((s) => STAGE[s]).join(',') : null
}

function hasAudio(file) {
  return new Promise((resolve) => {
    const p = spawn('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'a:0',
      '-show_entries',
      'stream=index',
      '-of',
      'csv=p=0',
      file,
    ])
    let out = ''
    p.stdout.on('data', (d) => (out += d))
    p.on('error', () => resolve(false))
    p.on('close', () => resolve(out.trim().length > 0))
  })
}

/**
 * Clean the audio of `file` in place: the video is copied, the audio is
 * filtered and re-encoded to AAC, and the result replaces `file`. Resolves
 * true when it cleaned, false when there was nothing to do (preset off, no
 * audio track); rejects when ffmpeg fails, leaving `file` as it was.
 * ffmpeg's output goes to `logStream` when given.
 */
export async function cleanRenderAudio(file, preset, { audioBitrate = '192k', logStream = null } = {}) {
  const filter = audioCleanFilter(preset)
  if (!filter) return false
  if (!(await hasAudio(file))) return false

  // Same directory so the rename stays on one filesystem; the .mp4 extension
  // is what lets ffmpeg pick the container.
  const tmp = path.join(path.dirname(file), `.${path.basename(file, '.mp4')}.clean.mp4`)
  const args = [
    '-y',
    '-v',
    'error',
    '-i',
    file,
    '-map',
    '0:v?',
    '-map',
    '0:a',
    '-c:v',
    'copy',
    '-af',
    filter,
    '-c:a',
    'aac',
    '-b:a',
    audioBitrate,
    '-movflags',
    '+faststart',
    tmp,
  ]
  logStream?.write(`\n=== audio clean (${preset}): ffmpeg ${args.join(' ')} ===\n`)
  await new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', args)
    let err = ''
    p.stderr.on('data', (d) => {
      err += d
      logStream?.write(d)
    })
    p.on('error', reject)
    p.on('close', (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`audio clean failed (ffmpeg ${code}): ${err.trim().split('\n').pop()}`)),
    )
  }).catch((e) => {
    rmSync(tmp, { force: true })
    throw e
  })
  renameSync(tmp, file)
  return true
}
