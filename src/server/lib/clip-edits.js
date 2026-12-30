import { execFileSync, spawn } from 'child_process'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'fs'
import path from 'path'

// Quick actions run on a single library clip with no project involved. Everything
// they need is one ffmpeg invocation (plus whisper for subtitles), so there is no
// project task, no project dir, and nothing shows up in the Projects tab.
import { CLIPS_DIR, inboxMaster, newId } from './ingest.js'
import { logger, since } from './log.js'

const log = logger('clip-edits')
const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..')
const LIBRARY_DIR = path.join(REPO_ROOT, 'library')
// Python helper scripts live alongside the server, in src/server/scripts/.
const SCRIPTS_DIR = path.resolve(import.meta.dirname, '..', 'scripts')
// A clip is a dir: `clips/<uuid>/master.mp4`, with `source.json` recording the name
// the file arrived under. The uuid is the identity — the file name is only what the
// UI shows, and two clips can share one. A successful ingest promotes its library
// dir straight into this pool, so ingested footage and clips pasted in by hand are
// the same thing in the same list.
export { CLIPS_DIR, newId }
const EDITS_DIR = path.join(LIBRARY_DIR, '.edits')

export const VIDEO_RE = /\.(mp4|mov|avi|mkv|webm)$/i
const AUDIO_RE = /\.(mp3|m4a|wav|aac)$/i
// Outputs are named <base>.ave-<action>.<ext> so a dir can tell them apart from
// the media without a side database.
export const EDITED_RE = /\.ave-[a-z-]+(-\d+)?\.[^.]+$/i

const ASPECTS = { '9:16': 9 / 16, '1:1': 1, '16:9': 16 / 9 }

// jobId -> job. Jobs are also journalled to disk so a restart does not lose results.
const jobs = new Map()
// clip id -> jobId, so one clip cannot have two edits racing on the same output.
const busyClips = new Map()

export function readSourceMeta(dir) {
  try {
    return JSON.parse(readFileSync(path.join(dir, 'source.json'), 'utf-8'))
  } catch {
    return null
  }
}

/** The media inside a clip dir; `master.mp4` is the name the rest of ave assumes. */
export function masterOf(dir) {
  try {
    const files = readdirSync(dir)
    for (const f of files) {
      if (/^master\./i.test(f) && (VIDEO_RE.test(f) || AUDIO_RE.test(f))) return path.join(dir, f)
    }
    // A dir whose media was renamed still counts as a clip; an action's own output
    // sitting beside its source does not.
    const loose = files.find((f) => (VIDEO_RE.test(f) || AUDIO_RE.test(f)) && !EDITED_RE.test(f))
    return loose ? path.join(dir, loose) : null
  } catch {
    return null
  }
}

/** Every clip dir in the pool. A dir with no video in it is not a clip. */
export function listClipDirs() {
  try {
    if (!existsSync(CLIPS_DIR)) return []
    return readdirSync(CLIPS_DIR)
      .map((d) => path.join(CLIPS_DIR, d))
      .filter((dir) => {
        try {
          return statSync(dir).isDirectory() && masterOf(dir) != null
        } catch {
          return false
        }
      })
      .sort()
  } catch {
    return []
  }
}

/**
 * What to call a clip's media when it leaves the pool: the name it arrived under,
 * with the extension it actually has. An `extract-audio` output inherits the
 * source's name, so its stem and its extension disagree — and the bytes decide,
 * because a file named `.mp4` that is really MP3 will not play.
 */
export function saveNameFor(dir) {
  const media = masterOf(dir)
  if (!media) return null
  const meta = readSourceMeta(dir)
  const stem = meta?.originalName ? path.parse(meta.originalName).name : 'master'
  return `${stem}${path.extname(media)}`
}

/**
 * The dir for a clip, addressed the two ways anything here asks for one: by its
 * uuid, or by the original file name it arrived under. Nothing that persists keys
 * off the name — it is only how a human recognises the tile.
 */
export function clipDirFor(key) {
  if (!key) return null
  const k = path.basename(String(key))
  for (const dir of listClipDirs()) {
    if (path.basename(dir) === k) return dir
    const meta = readSourceMeta(dir)
    if (meta?.originalName && path.parse(meta.originalName).name === path.parse(k).name) return dir
  }
  return null
}

function ensureDirs() {
  if (!existsSync(CLIPS_DIR)) mkdirSync(CLIPS_DIR, { recursive: true })
  if (!existsSync(EDITS_DIR)) mkdirSync(EDITS_DIR, { recursive: true })
}

// Only an id we minted, so the sweep can never touch a dir a human put there.
const CLIP_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * An empty dir under a uuid is the wreck of an action that was interrupted: the
 * job that made it lived in memory, so nothing will ever finish it. Sweeping is
 * only safe at startup, before a job can be running, which is why the server calls
 * this once rather than a timer calling it forever.
 */
export function sweepOrphanClips() {
  if (!existsSync(CLIPS_DIR)) return 0
  let removed = 0
  for (const entry of readdirSync(CLIPS_DIR)) {
    if (!CLIP_ID_RE.test(entry)) continue
    const dir = path.join(CLIPS_DIR, entry)
    try {
      if (!statSync(dir).isDirectory() || masterOf(dir)) continue
      rmSync(dir, { recursive: true, force: true })
      removed += 1
    } catch {
      /* leave it; a later start can try again */
    }
  }
  return removed
}

function jobFile(id) {
  return path.join(EDITS_DIR, `${id}.json`)
}

function persist(job) {
  ensureDirs()
  try {
    writeFileSync(jobFile(job.id), JSON.stringify(job, null, 2), 'utf-8')
  } catch (err) {
    log.error({ job: job.id, err: err.message }, `failed to persist job ${job.id}: ${err.message}`)
  }
}

export function getJob(id) {
  if (jobs.has(id)) return jobs.get(id)
  const f = jobFile(id)
  if (!existsSync(f)) return null
  try {
    return JSON.parse(readFileSync(f, 'utf-8'))
  } catch {
    return null
  }
}

/**
 * Turning a clip in place.
 *
 * A quarter turn does not need the picture re-encoded: every player, ffmpeg and
 * melt read the display matrix an MP4 carries, so the turn is a remux
 * (`-c copy`) that rewrites that matrix and leaves the pixels alone. That is
 * what makes this cheap enough to be a tap — a 2.4 GB proxy is copied in
 * seconds, not re-encoded in minutes — and reversible, which is why this one
 * action writes to the clip itself instead of deriving a new one.
 *
 * Both the master and the proxy are turned together. The proxy is what the
 * ingest UI scrubs, so leaving it upright would show the clip one way and
 * render it another.
 */

/** A media file's length in seconds straight from ffprobe, null when it cannot be read. */
export function probeDuration(file) {
  try {
    const out = execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file],
      { encoding: 'utf-8', timeout: 15000 },
    )
    const n = Number(out.trim())
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
  } catch {
    return null
  }
}

/**
 * A media file's length in seconds, null when it cannot be read. Tiles show it,
 * so it is cached beside the clip (`.duration.json`, keyed on the file's size and
 * mtime) and ffprobe runs once per file, not once per listing.
 */
export function durationOf(dir, file) {
  let st
  try {
    st = statSync(file)
  } catch {
    return null
  }
  const cache = path.join(dir, '.duration.json')
  try {
    const c = JSON.parse(readFileSync(cache, 'utf-8'))
    if (c.size === st.size && c.mtimeMs === st.mtimeMs && Number.isFinite(c.duration)) return c.duration
  } catch {}
  const duration = probeDuration(file)
  if (duration != null) {
    try {
      writeFileSync(cache, JSON.stringify({ size: st.size, mtimeMs: st.mtimeMs, duration }) + '\n', 'utf-8')
    } catch {}
  }
  return duration
}

// A dropped file has no dir of its own to keep `.duration.json` in, so its length
// is remembered here: path -> { key, duration }.
const dropDurations = new Map()

/** The length of a pair from listInbox, null while it is still being copied. */
export function dropDuration(pair) {
  // No moov atom until the copy ends, so there is nothing to read yet.
  if (pair.copying) return null
  const file = inboxMaster(pair)
  const key = `${pair.masterSize}:${pair.modifiedAt}`
  const hit = dropDurations.get(file)
  if (hit?.key === key) return hit.duration
  const duration = probeDuration(file)
  dropDurations.set(file, { key, duration })
  return duration
}

/** Degrees of display rotation a file carries, 0..270, 0 when it has none. */
export function rotationOf(file) {
  try {
    const out = execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream_side_data=rotation',
        '-of',
        'default=nw=1:nk=1',
        file,
      ],
      { encoding: 'utf-8' },
    )
    return normalizeRotation(Number(out.trim().split('\n')[0]))
  } catch {
    return 0
  }
}

/** Any angle as one of 0, 90, 180, 270 counter-clockwise. */
export function normalizeRotation(deg) {
  const n = Number(deg)
  if (!Number.isFinite(n)) return 0
  const wrapped = (((Math.round(n / 90) * 90) % 360) + 360) % 360
  return wrapped
}

/** The videos a turn applies to: the clip's own media and its proxy. */
export function rotatableFiles(dir) {
  const files = []
  const master = masterOf(dir)
  if (master && VIDEO_RE.test(master)) files.push(master)
  const proxy = path.join(dir, 'proxy.mp4')
  if (existsSync(proxy)) files.push(proxy)
  return files
}

/**
 * Set a clip's rotation to `degrees` (absolute, counter-clockwise). ffmpeg's
 * `-display_rotation` replaces whatever the file carried rather than adding to
 * it, so the caller passes where the clip should end up, not how far to turn.
 * Returns the angle every file now carries.
 */
export function setClipRotation(dir, degrees) {
  const want = normalizeRotation(degrees)
  for (const file of rotatableFiles(dir)) setFileRotation(file, want)
  return want
}

/**
 * One video file turned to `degrees` (absolute), in place, by rewriting its
 * display rotation with a stream copy. Also used on a ready reel's excerpts,
 * which are stream copies of the master cut before a later turn.
 */
export function setFileRotation(file, degrees) {
  const want = normalizeRotation(degrees)
  {
    if (rotationOf(file) === want) return want
    // Written beside the original and moved over it only once ffmpeg is happy,
    // so an interrupted turn cannot leave a clip with half a file.
    const tmp = `${file}.turning${path.extname(file)}`
    try {
      // The picture, the sound and any subtitles — not `-map 0`, which also takes
      // the timecode track a DJI file carries and which mp4 cannot be handed back
      // ("Could not find tag for codec none in stream #2"). The muxer writes its
      // own timecode track from the input's metadata anyway, so nothing is lost.
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-v',
          'error',
          '-display_rotation',
          String(want),
          '-i',
          file,
          '-map',
          '0:v',
          '-map',
          '0:a?',
          '-map',
          '0:s?',
          '-c',
          'copy',
          tmp,
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] },
      )
      renameSync(tmp, file)
    } catch (err) {
      // execFileSync's own message is just the command line; what ffmpeg said is
      // the useful part, and it is what the UI shows.
      const said = String(err.stderr ?? '')
        .trim()
        .split('\n')
        .slice(-2)
        .join(' ')
      throw new Error(`Could not turn ${path.basename(file)}${said ? `: ${said}` : ''}`)
    } finally {
      try {
        if (existsSync(tmp)) rmSync(tmp, { force: true })
      } catch {}
    }
  }
  return want
}

export function listJobs(clip) {
  ensureDirs()
  return readdirSync(EDITS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => getJob(f.replace(/\.json$/, '')))
    .filter((j) => j && (!clip || j.clip === clip))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
}

/** A clip is busy while an edit derived from it is still running. */
/** True while any quick action runs on any clip. */
export function anyClipBusy() {
  return busyClips.size > 0
}

export function isClipBusy(clip) {
  return busyClips.has(clip)
}

/**
 * Build the ffmpeg argv for an action, or throw if the params are unusable.
 * Kept pure so it is trivially testable and so the route can validate before
 * committing to a job.
 */
function ffmpegArgsFor(action, params, inPath, outPath) {
  switch (action) {
    case 'center':
      // "Center" in ave means audio centering: collapse stereo to a centred mono
      // image so a clip recorded on one channel is not stuck in one ear.
      return ['-y', '-i', inPath, '-af', 'pan=stereo|c0=0.5*FL+0.5*FR|c1=0.5*FL+0.5*FR', '-c:v', 'copy', outPath]

    case 'drop-channel': {
      const channel = params.channel ?? 'left'
      if (channel !== 'left' && channel !== 'right') throw new Error('channel must be left or right')
      // Silence one side and leave the other where it is. Unlisted outputs in a pan
      // expression are silent, so dropping left is simply "c1 comes from c1".
      // Deliberately does NOT re-centre: that is what stacking `center` after is for.
      const pan = channel === 'left' ? 'pan=stereo|c1=c1' : 'pan=stereo|c0=c0'
      return ['-y', '-i', inPath, '-af', pan, '-c:v', 'copy', outPath]
    }

    case 'mix': {
      // The render page's channel mixer, for one clip: both sources to both ears,
      // each at its own gain (0-2), with the same limiter the render mix uses.
      const gain = (v) => {
        const n = Number(v)
        if (!isFinite(n)) throw new Error('left and right must be gains between 0 and 2')
        return Math.max(0, Math.min(2, n))
      }
      const l = gain(params.left ?? 0.5)
      const r = gain(params.right ?? 0.5)
      const pan = `pan=stereo|c0=${l}*FL+${r}*FR|c1=${l}*FL+${r}*FR,alimiter=limit=0.94:level=disabled`
      return ['-y', '-i', inPath, '-af', pan, '-c:v', 'copy', outPath]
    }

    case 'crop': {
      const aspect = params.aspect ?? '9:16'
      const r = ASPECTS[aspect]
      if (!r) throw new Error(`aspect must be one of ${Object.keys(ASPECTS).join(', ')}`)
      // Centre crop to the largest rectangle of the target ratio that fits.
      const crop = `crop='min(iw,ih*${r})':'min(ih,iw/${r})'`
      return ['-y', '-i', inPath, '-vf', crop, '-c:a', 'copy', outPath]
    }

    case 'trim': {
      const start = Number(params.start ?? 0)
      const end = Number(params.end)
      if (!isFinite(start) || start < 0) throw new Error('start must be a non-negative number of seconds')
      if (!isFinite(end) || end <= start) throw new Error('end must be a number of seconds greater than start')
      // -ss before -i seeks on keyframes, which is fast and accurate enough for a
      // phone trim, and lets us stream-copy instead of re-encoding.
      return ['-y', '-ss', String(start), '-to', String(end), '-i', inPath, '-c', 'copy', outPath]
    }

    case 'mute':
      return ['-y', '-i', inPath, '-an', '-c:v', 'copy', outPath]

    case 'extract-audio':
      return ['-y', '-i', inPath, '-vn', '-b:a', '192k', outPath]

    default:
      throw new Error(`unknown action: ${action}`)
  }
}

export const ACTIONS = ['center', 'drop-channel', 'mix', 'crop', 'trim', 'mute', 'extract-audio', 'subtitles']

function outputExt(action) {
  return action === 'extract-audio' ? '.mp3' : '.mp4'
}

function run(bin, args, job, cwd) {
  return new Promise((resolve, reject) => {
    job.command = `${bin} ${args.join(' ')}`
    const proc = spawn(bin, args, cwd ? { cwd } : undefined)
    let tail = ''
    const collect = (d) => {
      // ffmpeg is chatty; keep only enough to explain a failure.
      tail = (tail + d.toString()).slice(-4000)
    }
    proc.stdout.on('data', collect)
    proc.stderr.on('data', collect)
    proc.on('close', (code) => {
      job.log = tail
      if (code === 0) resolve()
      else reject(new Error(`${path.basename(bin)} exited with code ${code}`))
    })
    proc.on('error', (err) => {
      job.log = tail
      reject(new Error(`${path.basename(bin)} failed to start: ${err.message}`))
    })
  })
}

function subtitlesScript() {
  const darwin = path.join(SCRIPTS_DIR, 'generate-subtitles.darwin.py')
  const generic = path.join(SCRIPTS_DIR, 'generate-subtitles.py')
  return process.platform === 'darwin' && existsSync(darwin) ? darwin : generic
}

/**
 * Burn subtitles into the clip: extract audio, transcribe with the same whisper
 * script the pipeline uses, then render the SRT into the picture.
 */
async function runSubtitles(job, inPath, outPath, params) {
  const scratchBase = path.join(EDITS_DIR, job.id)
  const wav = `${scratchBase}.wav`
  const jsonOut = `${scratchBase}.json`
  const srt = `${scratchBase}.subtitle.srt`
  const cleanup = [wav, jsonOut, srt]

  try {
    await run('ffmpeg', ['-y', '-i', inPath, '-vn', '-ac', '1', '-ar', '16000', wav], job)

    const args = [subtitlesScript(), wav, jsonOut]
    if (params.language) args.push(params.language)
    await run('python3', args, job, REPO_ROOT)

    if (!existsSync(srt)) throw new Error('transcription produced no SRT')

    // Burn in with melt, not ffmpeg's `subtitles` filter: that filter needs libass,
    // which a stock Homebrew ffmpeg is not built with, whereas melt is already a hard
    // dependency of the render pipeline and its subtitle filter reads plain SRT.
    await run(
      'melt',
      [
        inPath,
        '-filter',
        'subtitle',
        `resource=${srt}`,
        '-consumer',
        `avformat:${outPath}`,
        'acodec=aac',
        'vcodec=libx264',
      ],
      job,
    )
  } finally {
    for (const f of cleanup) {
      try {
        if (existsSync(f)) unlinkSync(f)
      } catch {}
    }
  }
}

/**
 * Start a quick action on one clip. Returns the job immediately; the work runs in
 * the background and the caller polls GET .../edits/:id.
 * Throws synchronously on bad input so the route can answer 400 instead of 202.
 */
export function startEdit({ clip, action, params = {} }) {
  ensureDirs()

  if (!ACTIONS.includes(action)) throw new Error(`action must be one of ${ACTIONS.join(', ')}`)

  const parentDir = clipDirFor(clip)
  const inPath = parentDir ? masterOf(parentDir) : null
  if (!inPath) throw new Error('Clip not found')
  if (busyClips.has(clip)) throw new Error('An edit is already running for this clip')

  // An output is a clip in its own right: its own uuid dir, its own source.json
  // naming the clip it came from and the trail of actions behind it. That is what
  // lets a result be edited again, trashed, shared or opened at a URL like any
  // other clip — the pool holds one kind of thing, not clips and outputs.
  const parentMeta = readSourceMeta(parentDir) ?? {}
  const id = newId()
  const outDir = path.join(CLIPS_DIR, id)
  mkdirSync(outDir, { recursive: true })
  const outExt = outputExt(action)
  const outPath = path.join(outDir, `master${outExt}`)

  // Validate params up front (throws for a bad aspect/trim range).
  let ffmpegArgs = null
  try {
    ffmpegArgs = action === 'subtitles' ? null : ffmpegArgsFor(action, params, inPath, outPath)
  } catch (err) {
    try {
      rmSync(outDir, { recursive: true, force: true })
    } catch {}
    throw err
  }

  const job = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    clip,
    action,
    params,
    status: 'running',
    output: id,
    // What the result should be called when it leaves the pool: the parent's name
    // with the extension this action produces, since `extract-audio` changes it.
    outputName: `${parentMeta.originalName ? path.parse(parentMeta.originalName).name : 'master'}${outExt}`,
    error: null,
    command: null,
    log: '',
    startedAt: new Date().toISOString(),
    finishedAt: null,
  }
  jobs.set(job.id, job)
  busyClips.set(clip, job.id)
  persist(job)
  const t0 = performance.now()
  log.info({ job: job.id, clip, action, params }, `${action} on clip ${clip} started (job ${job.id})`)

  const work = action === 'subtitles' ? runSubtitles(job, inPath, outPath, params) : run('ffmpeg', ffmpegArgs, job)

  work
    .then(() => {
      if (!existsSync(outPath)) throw new Error('the action produced no output file')
      writeFileSync(
        path.join(outDir, 'source.json'),
        JSON.stringify(
          {
            id,
            originalName: parentMeta.originalName ?? null,
            sidecarName: null,
            ingestedAt: new Date().toISOString(),
            origin: 'action',
            action,
            derivedFrom: path.basename(parentDir),
            chain: [...(parentMeta.chain ?? []), action],
          },
          null,
          2,
        ),
        'utf-8',
      )
      job.status = 'completed'
      log.info({ job: job.id, clip, action, ms: since(t0) }, `${action} on clip ${clip} finished in ${since(t0)}ms`)
    })
    .catch((err) => {
      job.status = 'failed'
      job.error = err.message
      job.output = null
      log.error(
        { job: job.id, clip, action, ms: since(t0), err: err.message },
        `${action} on clip ${clip} failed after ${since(t0)}ms: ${err.message}`,
      )
      // A failed action leaves no half-made clip behind.
      try {
        rmSync(outDir, { recursive: true, force: true })
      } catch {}
    })
    .finally(() => {
      job.finishedAt = new Date().toISOString()
      busyClips.delete(clip)
      persist(job)
    })

  return job
}

/** The video file for a clip id or original name, or null when it is not in the pool. */
export function clipPath(key) {
  const dir = clipDirFor(key)
  return dir ? masterOf(dir) : null
}
