import { spawn } from 'child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'fs'
import path from 'path'
import { clipDirFor, clipPath, listClipDirs } from './clip-edits.js'
import { getSettings } from './settings.js'
import { buildSrt, transcriptToSrtEntries } from './srt.js'
import { logger, since } from './log.js'

const log = logger('clip-subtitles')

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..')
const SCRIPTS_DIR = path.resolve(import.meta.dirname, '..', 'scripts')
const SCRATCH_DIR = path.join(REPO_ROOT, 'library', '.subtitles')

/**
 * Transcription is a sidecar, not a new clip. The burn-in quick action already
 * exists and produces a second file; this one leaves the media alone and drops
 * `master.srt` inside the clip dir, which is what makes the pool searchable and
 * what the clip list already surfaces as `sidecarExt`.
 *
 * Jobs run strictly one at a time. Twenty clips dropped in at once is a normal
 * upload, and twenty concurrent whisper passes would take the machine down with
 * them.
 */
const queue = []
/** clip name -> "queued" | "running" */
const state = new Map()
let active = null

/** True while a clip transcription is queued or running (user work first). */
export function subtitlesBusy() {
  return active != null || queue.length > 0
}

export function stemOf(clip) {
  return clip.replace(/\.[^.]+$/, '')
}

/**
 * The sidecar lives inside the clip dir, not beside it in the pool, so a clip is
 * self-contained: `<clip>/master.mp4` and `<clip>/master.srt`. The name is fixed
 * rather than derived from the original file, because two clips can share a name.
 */
export function srtPathFor(clip) {
  const dir = clipDirFor(clip)
  return dir ? path.join(dir, 'master.srt') : null
}

/**
 * A clip whisper heard nothing in. Recorded so a silent clip is not retranscribed
 * on every backfill: the answer will not change, and the pass is not cheap.
 */
function noSpeechPathFor(clip) {
  const dir = clipDirFor(clip)
  return dir ? path.join(dir, '.master.nosubs') : null
}

/**
 * An empty SRT is not subtitles. Whisper writes one for a clip with no speech,
 * and treating that as success left a zero-byte file claiming the clip was
 * captioned.
 */
export function hasSubtitles(clip) {
  const p = srtPathFor(clip)
  if (!p) return false
  try {
    return existsSync(p) && statSync(p).size > 0
  } catch {
    return false
  }
}

export function isSilent(clip) {
  const p = noSpeechPathFor(clip)
  return p ? existsSync(p) : false
}

/** "ready" | "silent" | "queued" | "running" | "none" for one clip. */
export function subtitleState(clip) {
  const live = state.get(clip)
  if (live) return live
  if (hasSubtitles(clip)) return 'ready'
  if (isSilent(clip)) return 'silent'
  return 'none'
}

/**
 * Show a clip as transcribing while something else does it (the ingest stage,
 * whisper.cpp on Metal), so its page and the queue agree it is busy.
 */
export function trackExternal(clip, promise) {
  state.set(clip, 'running')
  const done = () => state.delete(clip)
  promise.then(done, done)
}

/**
 * `master.srt` from the transcript the ingest stage wrote, so a clip that went
 * through ingest needs no second pass of the (slow, CPU-only) PyTorch whisper the
 * captions queue uses. "ready", "silent" (no speech) or null (no transcript).
 */
export function writeSrtFromTranscript(clip) {
  const dir = clipDirFor(clip)
  if (!dir) return null
  let doc = null
  for (const f of ['transcript.large.json', 'transcript.base.json']) {
    try {
      doc = JSON.parse(readFileSync(path.join(dir, f), 'utf-8'))
      break
    } catch {}
  }
  if (!doc) return null
  const entries = transcriptToSrtEntries(doc)
  if (!entries.length) {
    writeFileSync(noSpeechPathFor(clip), '')
    return 'silent'
  }
  writeFileSync(srtPathFor(clip), buildSrt(entries), 'utf-8')
  try {
    if (existsSync(noSpeechPathFor(clip))) unlinkSync(noSpeechPathFor(clip))
  } catch {}
  return 'ready'
}

/** Every clip in the pool that could be transcribed but has not been. */
export function clipsMissingSubtitles() {
  return listClipDirs()
    .map((dir) => path.basename(dir))
    .filter((id) => !hasSubtitles(id) && !isSilent(id) && !state.has(id))
}

/**
 * Queue one clip, addressed by its id. Idempotent: a clip already queued, running,
 * or carrying an SRT is left alone unless `force` is set, so the auto-run on
 * upload can be fired at anything without checking first.
 */
export function enqueueSubtitles(clip, { force = false } = {}) {
  if (!clipPath(clip)) return false
  if (state.has(clip)) return false
  if ((hasSubtitles(clip) || isSilent(clip)) && !force) return false
  queue.push(clip)
  state.set(clip, 'queued')
  pump()
  return true
}

function pump() {
  if (active || queue.length === 0) return
  const clip = queue.shift()
  active = clip
  state.set(clip, 'running')
  const t0 = performance.now()
  log.info({ clip, queued: queue.length }, `transcribing clip ${clip}`)
  transcribe(clip)
    .then(() => log.info({ clip, ms: since(t0) }, `transcribed clip ${clip} in ${since(t0)}ms`))
    .catch((err) =>
      log.error(
        { clip, ms: since(t0), err: err.message },
        `transcribing clip ${clip} failed after ${since(t0)}ms: ${err.message}`,
      ),
    )
    .finally(() => {
      state.delete(clip)
      active = null
      pump()
    })
}

function subtitlesScript() {
  const darwin = path.join(SCRIPTS_DIR, 'generate-subtitles.darwin.py')
  const generic = path.join(SCRIPTS_DIR, 'generate-subtitles.py')
  return process.platform === 'darwin' && existsSync(darwin) ? darwin : generic
}

function run(bin, args, cwd) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, cwd ? { cwd } : undefined)
    let tail = ''
    const collect = (d) => {
      tail = (tail + d.toString()).slice(-4000)
    }
    proc.stdout.on('data', collect)
    proc.stderr.on('data', collect)
    proc.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`${path.basename(bin)} exited ${code}: ${tail.slice(-400)}`)),
    )
    proc.on('error', (err) => reject(new Error(`${path.basename(bin)} failed to start: ${err.message}`)))
  })
}

async function transcribe(clip) {
  const inPath = clipPath(clip)
  if (!inPath) return
  if (!existsSync(SCRATCH_DIR)) mkdirSync(SCRATCH_DIR, { recursive: true })
  const base = path.join(SCRATCH_DIR, `${Date.now()}-${stemOf(clip)}`.replace(/[^\w.-]/g, '_'))
  const wav = `${base}.wav`
  const jsonOut = `${base}.json`
  // The script derives this name from the json path; it is not ours to choose.
  const srt = `${base}.subtitle.srt`

  try {
    await run('ffmpeg', ['-nostdin', '-y', '-v', 'error', '-i', inPath, '-vn', '-ac', '1', '-ar', '16000', wav])

    const { subtitleLanguage } = getSettings()
    const args = [subtitlesScript(), wav, jsonOut]
    if (subtitleLanguage) args.push(subtitleLanguage)
    await run('python3', args, REPO_ROOT)

    if (!existsSync(srt)) throw new Error('transcription produced no SRT')
    if (statSync(srt).size === 0) {
      // Ran fine, heard nothing. Record that instead of filing an empty sidecar.
      writeFileSync(noSpeechPathFor(clip), '')
      try {
        if (existsSync(srtPathFor(clip))) unlinkSync(srtPathFor(clip))
      } catch {}
    } else {
      try {
        if (existsSync(noSpeechPathFor(clip))) unlinkSync(noSpeechPathFor(clip))
      } catch {}
      renameSync(srt, srtPathFor(clip))
    }
  } finally {
    for (const f of [wav, jsonOut, srt]) {
      try {
        if (existsSync(f)) unlinkSync(f)
      } catch {}
    }
  }
}
