// Deterministic sync between two recordings of the same session (a webcam and a
// screencast, say): how far apart their clocks are, with no model involved.
//
//   1. Audio. When both have real sound, line up their loudness envelopes
//      (100 Hz) by cross-correlation: exact to a frame or so. Searched around
//      the timestamp estimate when there is one, else over the whole of B.
//   2. Start times. Each recording's wall-clock start, from (in order) its
//      video metadata creation_time (UTC), a date-time in its file name, or a
//      date-time in the original name it was imported under (local time).
//
// File-system dates are never used: a re-encode or a copy resets them (one
// screencast's said two days after it was recorded).
//
// Result: offset such that  time in B = time in A + offset  (seconds).

import { execFileSync, spawnSync } from 'child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'fs'
import path from 'path'
import { readAve } from './ave-project.js'

const NAME_TS = /(\d{4})[-_ ]?(\d{2})[-_ ]?(\d{2})[-_ T]?(\d{2})[-_:]?(\d{2})[-_:]?(\d{2})/
const fmt = (ms) => new Date(ms).toLocaleString('en-GB', { hour12: false })

/** A date-time written into a file name, read as local time; null if none. */
export function nameClock(name) {
  const m = typeof name === 'string' ? name.match(NAME_TS) : null
  if (!m) return null
  const [, y, mo, d, h, mi, s] = m.map(Number)
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null
  const t = new Date(y, mo - 1, d, h, mi, s).getTime()
  return Number.isFinite(t) ? t : null
}

function metadataClock(file) {
  try {
    const out = JSON.parse(
      execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'stream_tags=creation_time:format_tags=creation_time', '-of', 'json', file],
        { encoding: 'utf8' },
      ),
    )
    const tag = (out.streams ?? []).map((s) => s.tags?.creation_time).find(Boolean) ?? out.format?.tags?.creation_time
    const t = tag ? new Date(tag).getTime() : NaN
    // 1970 / 1904 epochs are what a recorder writes when it has no clock.
    return Number.isFinite(t) && t > Date.UTC(2000, 0, 1) ? t : null
  } catch {
    return null
  }
}

/**
 * The name a public file was imported under. ave.json sourceNames and import
 * records that name the public file win; an import record that names no public
 * file is matched by time: it is the one imported shortly before the file was
 * written, when that is the only such record.
 */
export function importedName(projDir, file) {
  const ave = readAve(path.basename(projDir))
  if (ave?.sourceNames?.[file]) return ave.sourceNames[file]
  const dir = path.join(projDir, '__ingestion')
  let records = []
  try {
    records = readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => {
        try {
          return JSON.parse(readFileSync(path.join(dir, d.name, 'source.json'), 'utf8'))
        } catch {
          return null
        }
      })
      .filter(Boolean)
  } catch {
    return null
  }
  const named = records.find((r) => r.publicName === file)
  if (named?.originalName) return named.originalName
  let born
  try {
    born = statSync(path.join(projDir, 'public', file)).birthtimeMs
  } catch {
    return null
  }
  const near = records.filter(
    (r) =>
      !r.publicName &&
      r.originalName &&
      r.ingestedAt &&
      born - Date.parse(r.ingestedAt) >= -60_000 &&
      born - Date.parse(r.ingestedAt) <= 30 * 60_000,
  )
  return near.length === 1 ? near[0].originalName : null
}

function mediaSeconds(file) {
  try {
    const n = Number(
      execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
        encoding: 'utf8',
      }).trim(),
    )
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

/**
 * Readings of a recording's wall-clock start, best first, each with where it
 * came from. Metadata is offered twice: many cameras stamp creation_time when
 * the file closes, so it can be the END of the recording.
 */
export function startClocks(projDir, file) {
  const p = path.join(projDir, 'public', file)
  const seconds = mediaSeconds(p)
  const out = []
  const meta = metadataClock(p)
  if (meta) {
    out.push({ ms: meta, seconds, how: `${file}: video metadata says it started ${fmt(meta)}` })
    if (seconds)
      out.push({ ms: meta - seconds * 1000, seconds, how: `${file}: video metadata says it ended ${fmt(meta)}` })
  }
  const own = nameClock(file)
  if (own) out.push({ ms: own, seconds, how: `${file}: its file name says ${fmt(own)}` })
  const orig = importedName(projDir, file)
  const fromOrig = nameClock(orig)
  if (fromOrig) out.push({ ms: fromOrig, seconds, how: `${file}: imported as ${orig}, which says ${fmt(fromOrig)}` })
  return out
}

/** The best single reading (see startClocks), or null. */
export function startClock(projDir, file) {
  return startClocks(projDir, file)[0] ?? null
}

const overlap = (a, b) =>
  a.seconds && b.seconds
    ? Math.max(0, Math.min(a.ms + a.seconds * 1000, b.ms + b.seconds * 1000) - Math.max(a.ms, b.ms))
    : 0

/**
 * The pair of readings to trust for two recordings of one session: the one
 * under which they overlap most (they were recorded together), the best
 * readings when nothing overlaps more than they do.
 */
function clockPair(projDir, a, b) {
  const as = startClocks(projDir, a)
  const bs = startClocks(projDir, b)
  if (!as.length || !bs.length) return null
  let pick = [as[0], bs[0]]
  let best = overlap(as[0], bs[0])
  for (const ca of as)
    for (const cb of bs) {
      const o = overlap(ca, cb)
      if (o > best + 1000) {
        best = o
        pick = [ca, cb]
      }
    }
  return pick
}

/** Loudness envelope at 100 Hz (log RMS, normalised), or null when the audio is silent or missing. */
function envelope(file, start = 0, length = null) {
  const SR = 4000
  const args = [
    '-v',
    'error',
    '-ss',
    String(start),
    ...(length ? ['-t', String(length)] : []),
    '-i',
    file,
    '-vn',
    '-ac',
    '1',
    '-ar',
    String(SR),
    '-f',
    's16le',
    '-',
  ]
  const r = spawnSync('ffmpeg', args, { maxBuffer: 1 << 30 })
  if (r.status !== 0 || !r.stdout?.length) return null
  const pcm = new Int16Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length >> 1)
  const hop = SR / 100
  const n = Math.floor(pcm.length / hop)
  const e = new Float64Array(n)
  let loudest = 0
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let j = i * hop; j < (i + 1) * hop; j++) sum += pcm[j] * pcm[j]
    const rms = Math.sqrt(sum / hop) / 32768
    loudest = Math.max(loudest, rms)
    e[i] = Math.log(rms + 1e-6)
  }
  if (loudest < 1e-3) return null // below about -60 dBFS throughout: no usable sound
  let mean = 0
  for (const v of e) mean += v
  mean /= n
  let sd = 0
  for (const v of e) sd += (v - mean) ** 2
  sd = Math.sqrt(sd / n) || 1
  for (let i = 0; i < n; i++) e[i] = (e[i] - mean) / sd
  return e
}

/** Best lag of `a` inside `b` (b index = a index + lag), over [lo, hi] in steps of `step` samples. */
function bestLag(a, b, lo, hi, step = 1) {
  let best = -Infinity
  let at = null
  for (let lag = lo; lag <= hi; lag += step) {
    let s = 0
    let n = 0
    for (let i = 0; i < a.length; i += step) {
      const j = i + lag
      if (j < 0 || j >= b.length) continue
      s += a[i] * b[j]
      n++
    }
    if (n > a.length / step / 2 && s / n > best) {
      best = s / n
      at = lag
    }
  }
  return at === null ? null : { lag: at, score: best }
}

/**
 * Offset from audio: a stretch of A's sound found in B. `guess` (seconds, from
 * the start times) narrows the search; without it the whole of B is searched.
 * Null when either has no sound or the match is weak.
 */
export function audioOffset(projDir, a, b, guess = null) {
  const fa = path.join(projDir, 'public', a)
  const fb = path.join(projDir, 'public', b)
  // A minute in, past any pre-roll; from the top when the recording is shorter.
  let aFrom = 60
  let A = envelope(fa, aFrom, 240)
  if (!A) {
    aFrom = 0
    A = envelope(fa, 0, 240)
  }
  if (!A) return null
  const B = envelope(fb)
  if (!B) return null
  let found
  if (guess !== null) {
    const centre = Math.round((aFrom + guess) * 100)
    found = bestLag(A, B, centre - 3000, centre + 3000, 1)
  } else {
    const coarse = bestLag(A, B, -A.length, B.length, 10)
    found = coarse && bestLag(A, B, coarse.lag - 20, coarse.lag + 20, 1)
  }
  if (!found || found.score < 0.35) return null
  return { offset: Math.round((found.lag / 100 - aFrom) * 1000) / 1000, score: Math.round(found.score * 100) / 100 }
}

/**
 * How to line B up with A: { offset, method, how } with time in B = time in A +
 * offset, or { error } saying why it cannot be worked out.
 */
export function syncOffset(projDir, a, b) {
  const pair = clockPair(projDir, a, b)
  const [ca, cb] = pair ?? [startClock(projDir, a), startClock(projDir, b)]
  const guess = pair ? (ca.ms - cb.ms) / 1000 : null
  const audio = audioOffset(projDir, a, b, guess)
  if (audio) {
    return {
      offset: audio.offset,
      method: 'audio',
      how: [
        `matched by sound (match ${audio.score})`,
        ...(guess !== null ? [`start times said ${guess >= 0 ? '+' : ''}${guess.toFixed(2)} s`] : []),
      ],
    }
  }
  if (guess !== null) {
    return {
      offset: Math.round(guess * 1000) / 1000,
      method: 'timestamps',
      how: [ca.how, cb.how, 'to the nearest second; the sound could not be matched'],
    }
  }
  const missing = [!ca && a, !cb && b].filter(Boolean).join(' and ')
  return {
    error: `Cannot sync: no recording start time for ${missing} (no video metadata, no date-time in its file name or imported name) and the sound of the two cannot be matched.`,
  }
}
