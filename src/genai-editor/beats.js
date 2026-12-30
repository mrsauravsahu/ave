// Beat detection for song-aligned cuts, with no audio library.
//
// The editor scores an edit to a track, so the cut points should land on that
// track's beats — not on a fixed 120 BPM grid, which puts every cut on the
// wrong bar for any song that is not exactly that tempo, and not on a whole
// number of bars, which made every genai cut come out the same length.
//
// So read the song: decode it to mono PCM with ffmpeg (already a hard dependency
// here), build an onset envelope, take the tempo from its autocorrelation, then
// the phase that best lines the beats up with the hits, and hand back the beat
// times themselves. The editor snaps each cut to the nearest of them.

import { execFile } from 'node:child_process'

const RATE = 22050 // enough for kicks and snares; small enough to hold in memory
const FRAME = 1024
const HOP = 512
const MIN_BPM = 60
const MAX_BPM = 180

function decode(file) {
  return new Promise((resolve, reject) => {
    execFile(
      'ffmpeg',
      ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'],
      { encoding: 'buffer', maxBuffer: 1 << 29 },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    )
  })
}

/** Frame energy, differenced and half-wave rectified — a peak where a hit lands. */
function onsetEnvelope(samples) {
  const env = []
  for (let i = 0; i + FRAME <= samples.length; i += HOP) {
    let e = 0
    for (let j = 0; j < FRAME; j++) {
      const x = samples[i + j]
      e += x * x
    }
    env.push(Math.sqrt(e / FRAME))
  }
  const out = new Float64Array(env.length)
  for (let i = 1; i < env.length; i++) out[i] = Math.max(0, env[i] - env[i - 1])
  return out
}

/**
 * The song's tempo and its beat times in seconds, or null when the audio is
 * silent, speech, or too short to tell. The onset envelope is autocorrelated for
 * the tempo, the phase that sums the most onset energy is the downbeat, and each
 * beat is nudged onto the nearest local hit.
 */
export async function detectBeats(file) {
  let raw
  try {
    raw = await decode(file)
  } catch {
    return null
  }

  const n = Math.floor((raw?.length ?? 0) / 2)
  if (n < FRAME * 8) return null
  const samples = new Float32Array(n)
  for (let i = 0; i < n; i++) samples[i] = raw.readInt16LE(i * 2) / 32768

  const onset = onsetEnvelope(samples)
  if (onset.length < 32) return null

  const fps = RATE / HOP
  const minLag = Math.round((60 / MAX_BPM) * fps)
  const maxLag = Math.round((60 / MIN_BPM) * fps)

  let bestLag = 0
  let bestScore = 0
  for (let lag = minLag; lag <= maxLag; lag++) {
    let score = 0
    for (let i = lag; i < onset.length; i++) score += onset[i] * onset[i - lag]
    if (score > bestScore) {
      bestScore = score
      bestLag = lag
    }
  }
  if (!bestLag || bestScore <= 0) return null

  // A doubled or tripled period correlates almost as well as the true one, which
  // would report a slow tempo for a fast track. Keep the shortest strong lag.
  for (let lag = minLag; lag < bestLag; lag++) {
    if (bestLag % lag) continue
    let score = 0
    for (let i = lag; i < onset.length; i++) score += onset[i] * onset[i - lag]
    if (score >= bestScore * 0.9) {
      bestLag = lag
      break
    }
  }

  // The phase (offset within one beat) that piles the beats up on the hits.
  let phase = 0
  let phaseScore = -1
  for (let p = 0; p < bestLag; p++) {
    let score = 0
    for (let i = p; i < onset.length; i += bestLag) score += onset[i]
    if (score > phaseScore) {
      phaseScore = score
      phase = p
    }
  }

  const bpm = Math.round((60 * fps) / bestLag)
  if (!Number.isFinite(bpm) || bpm <= 0) return null

  const beats = []
  for (let i = phase; i < onset.length; i += bestLag) {
    // Nudge each beat onto the nearest local onset peak so it sits on the hit.
    let peak = i
    for (let j = Math.max(0, i - 3); j <= Math.min(onset.length - 1, i + 3); j++) {
      if (onset[j] > onset[peak]) peak = j
    }
    beats.push(peak / fps)
  }
  return { bpm, beats }
}
