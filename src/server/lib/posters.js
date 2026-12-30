import { spawn, execFileSync } from 'child_process'
import { existsSync, mkdirSync, statSync, unlinkSync } from 'fs'
import { createHash } from 'crypto'
import path from 'path'
import { logger } from './log.js'

const log = logger('poster')

// Grids show a still, not a <video>. Decoding one frame server-side and serving a
// ~20kB JPEG beats making the browser range-request every clip in the list.
const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..')
const POSTER_DIR = path.join(REPO_ROOT, 'library', '.posters')

// Poster generation is slow enough that two requests for the same grid tile can
// overlap; share one ffmpeg run between them.
const inFlight = new Map()

function posterPath(sourcePath) {
  const key = createHash('sha1').update(sourcePath).digest('hex').slice(0, 16)
  return path.join(POSTER_DIR, `${key}.jpg`)
}

function isFresh(poster, sourcePath) {
  if (!existsSync(poster)) return false
  try {
    return statSync(poster).mtimeMs >= statSync(sourcePath).mtimeMs
  } catch {
    return false
  }
}

function generate(sourcePath, out) {
  // -ss before -i seeks without decoding the run-up. 0.1s avoids the black or
  // half-exposed first frame a lot of cameras produce.
  return ffmpegStill(
    ['-y', '-ss', '0.1', '-i', sourcePath, '-frames:v', '1', '-vf', 'scale=-2:360', '-q:v', '5', out],
    out,
    POSTER_DIR,
  )
}

function ffmpegStill(args, out, dir) {
  return new Promise((resolve, reject) => {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    const proc = spawn('ffmpeg', args)
    let err = ''
    proc.stderr.on('data', (d) => {
      err = (err + d.toString()).slice(-2000)
    })
    proc.on('close', (code) => {
      if (code === 0 && existsSync(out)) return resolve(out)
      try {
        if (existsSync(out)) unlinkSync(out)
      } catch {}
      reject(new Error(`poster generation failed (${code}): ${err.split('\n').slice(-3).join(' ')}`))
    })
    proc.on('error', (e) => reject(new Error(`ffmpeg failed to start: ${e.message}`)))
  })
}

/**
 * Path to a cached first-frame JPEG for a video, generating it if needed.
 * Cache is keyed on the source path and invalidated by mtime.
 */
export async function getPoster(sourcePath) {
  const out = posterPath(sourcePath)
  if (isFresh(out, sourcePath)) return out

  if (inFlight.has(out)) return inFlight.get(out)
  const work = generate(sourcePath, out).finally(() => inFlight.delete(out))
  inFlight.set(out, work)
  return work
}

/**
 * A render's thumbnail: its first frame, full size, as a JPEG beside it
 * (`out/render-<id>.thumbnail.jpg`, so deleting the render removes it too).
 * The title is on screen from 0s (reel titles start there, and text has no
 * fade in), so the first frame is the title card. Remade when the render is
 * newer than it.
 */
export async function getRenderThumbnail(videoPath) {
  const out = videoPath.replace(/\.mp4$/, '.thumbnail.jpg')
  if (isFresh(out, videoPath)) return out
  if (inFlight.has(out)) return inFlight.get(out)
  // No -ss: frame 0 exactly, the one a platform shows before playback.
  const work = ffmpegStill(['-y', '-i', videoPath, '-frames:v', '1', '-q:v', '2', out], out, path.dirname(out)).finally(
    () => inFlight.delete(out),
  )
  inFlight.set(out, work)
  return work
}

/**
 * One frame of a video at `t` seconds, as a small cached JPEG: what a moment of
 * a clip looks like. Cached per source path and time (to 0.1 s), remade when
 * the source is newer.
 */
export async function getFrame(sourcePath, t) {
  const at = Math.max(0, Math.round(t * 10) / 10)
  const key = createHash('sha1').update(`${sourcePath}@${at}`).digest('hex').slice(0, 16)
  const out = path.join(POSTER_DIR, 'frames', `${key}.jpg`)
  if (isFresh(out, sourcePath)) return out
  if (inFlight.has(out)) return inFlight.get(out)
  const work = ffmpegStill(
    ['-y', '-ss', String(at), '-i', sourcePath, '-frames:v', '1', '-vf', 'scale=-2:240', '-q:v', '6', out],
    out,
    path.dirname(out),
  ).finally(() => inFlight.delete(out))
  inFlight.set(out, work)
  return work
}

/**
 * Express handler body shared by the clip and project poster routes.
 * A clip with no decodable video (audio-only extracts) 404s rather than 500s.
 */
export async function sendPoster(res, sourcePath) {
  if (!existsSync(sourcePath)) return res.status(404).json({ error: 'File not found' })
  try {
    const poster = await getPoster(sourcePath)
    // Posters are immutable for a given source mtime; let the browser keep them.
    res.setHeader('Cache-Control', 'private, max-age=86400')
    res.sendFile(poster)
  } catch (err) {
    // Logged, not swallowed: on a phone the usual cause is that ffmpeg is not
    // installed, and the only symptom the browser gets is a missing image.
    log.error({ source: sourcePath, err: err.message }, `${sourcePath}: ${err.message}`)
    res.status(404).json({ error: 'No poster available' })
  }
}

const FILM_W = 128
const FILM_H = 72

/**
 * A strip of `frames` thumbnails spread evenly over a video, as one JPEG (the
 * frames side by side, 128x72 each): what a clip on the timeline shows as its
 * filmstrip. Cached per source and frame count, remade when the source is
 * newer. Only keyframes are decoded, so a long 4K source is quick; the nearest
 * one to each stop stands in for it.
 */
export async function getFilmstrip(sourcePath, frames) {
  const n = Math.max(2, Math.min(60, Math.round(Number(frames)) || 12))
  const key = createHash('sha1').update(`${sourcePath}#${n}`).digest('hex').slice(0, 16)
  const out = path.join(POSTER_DIR, 'filmstrips', `${key}.jpg`)
  if (isFresh(out, sourcePath)) return out
  if (inFlight.has(out)) return inFlight.get(out)
  const dur = parseFloat(
    execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', sourcePath], {
      encoding: 'utf-8',
    }),
  )
  if (!(dur > 0)) throw new Error('unreadable duration')
  const vf = `fps=${n}/${dur.toFixed(3)},scale=${FILM_W}:${FILM_H}:force_original_aspect_ratio=increase,crop=${FILM_W}:${FILM_H},tile=${n}x1`
  const run = (extra) =>
    ffmpegStill(
      ['-y', ...extra, '-i', sourcePath, '-an', '-sn', '-vf', vf, '-frames:v', '1', '-q:v', '6', out],
      out,
      path.dirname(out),
    )
  // Keyframes only is the fast way for a long source. It gives ffmpeg nothing to
  // work with when a short one has a keyframe or two, so that falls back to decoding it all.
  const work = run(['-skip_frame', 'nokey'])
    .catch(() => run([]))
    .finally(() => inFlight.delete(out))
  inFlight.set(out, work)
  return work
}

// The picture's own shape, as the filmstrip draws it: width over height with the
// width rounded to a whole even pixel at FILM_H tall, so the client and the strip
// agree on a frame's width to the pixel. Rotation metadata (a phone held upright)
// swaps the sides. Cached per file version, like the durations.
const aspectCache = new Map()
export function filmAspect(sourcePath) {
  let st
  try {
    st = statSync(sourcePath)
  } catch {
    return null
  }
  const key = `${st.size}:${st.mtimeMs}`
  const hit = aspectCache.get(sourcePath)
  if (hit?.key === key) return hit.value
  let value = null
  try {
    const out = JSON.parse(
      execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=width,height:stream_tags=rotate:stream_side_data=rotation',
          '-of',
          'json',
          sourcePath,
        ],
        { encoding: 'utf-8' },
      ),
    )
    const s = out.streams?.[0]
    let w = Number(s?.width),
      h = Number(s?.height)
    const rot =
      Math.abs(Number(s?.side_data_list?.find((d) => d.rotation != null)?.rotation ?? s?.tags?.rotate ?? 0)) % 180
    if (rot === 90) [w, h] = [h, w]
    if (w > 0 && h > 0) value = (2 * Math.round((FILM_H * w) / h / 2)) / FILM_H
  } catch {
    /* no video stream */
  }
  aspectCache.set(sourcePath, { key, value })
  return value
}

/**
 * `frames` thumbnails side by side, at the picture's own shape, taken `step`
 * seconds apart starting at `start`: the piece of a clip's filmstrip that is on
 * screen. The client asks for more of them as the timeline is zoomed in, so a
 * wide clip shows new frames instead of enlarged ones. Cached per request.
 * A step of a second or more only decodes keyframes; finer than that, the short
 * window asked for is decoded in full.
 */
// A zoomed timeline can ask for a dozen pieces at once, and each is an ffmpeg
// decode. Two at a time keeps the machine, and the browser's connections, free for
// the preview; the rest wait their turn.
const CHUNK_SLOTS = 2
let chunkRunning = 0
const chunkWaiting = []
async function chunkSlot(fn) {
  if (chunkRunning >= CHUNK_SLOTS) await new Promise((r) => chunkWaiting.push(r))
  chunkRunning++
  try {
    return await fn()
  } finally {
    chunkRunning--
    chunkWaiting.shift()?.()
  }
}

/** `x,y,w,h` as fractions of the picture, or null for all of it (or for anything unusable). */
export function parseFilmCrop(raw) {
  const v = String(raw ?? '')
    .split(',')
    .map(Number)
  if (v.length !== 4 || v.some((n) => !Number.isFinite(n))) return null
  const [x, y, w, h] = v.map((n) => Math.round(n * 1000) / 1000)
  if (x < 0 || y < 0 || w < 0.01 || h < 0.01 || x + w > 1.001 || y + h > 1.001) return null
  return x <= 0.001 && y <= 0.001 && w >= 0.999 && h >= 0.999 ? null : { x, y, w, h }
}

export async function getFilmChunk(sourcePath, start, step, frames, decodePath = sourcePath, crop = null) {
  const n = Math.max(1, Math.min(24, Math.round(Number(frames)) || 1))
  const at = Math.max(0, Math.round(Number(start) * 10) / 10) || 0
  const dt = Math.max(0.01, Math.min(3600, Number(step) || 1))
  const aspect = filmAspect(sourcePath)
  if (!aspect) throw new Error('no video stream')
  // A cropped clip's thumbnails are its cropped picture, at the crop's own shape.
  const fw = 2 * Math.round((FILM_H * aspect * (crop ? crop.w / crop.h : 1)) / 2)
  const cropKey = crop ? `#${crop.x},${crop.y},${crop.w},${crop.h}` : ''
  const key = createHash('sha1')
    .update(`${sourcePath}#chunk3#${at}#${dt.toFixed(4)}#${n}${cropKey}`)
    .digest('hex')
    .slice(0, 16)
  const out = path.join(POSTER_DIR, 'filmchunks', `${key}.jpg`)
  if (isFresh(out, sourcePath)) return out
  if (inFlight.has(out)) return inFlight.get(out)
  const cropVf = crop ? `crop=iw*${crop.w}:ih*${crop.h}:iw*${crop.x}:ih*${crop.y},` : ''
  const vf = `fps=1/${dt.toFixed(4)},${cropVf}scale=${fw}:${FILM_H},tile=${n}x1`
  const run = (extra) =>
    ffmpegStill(
      [
        '-y',
        ...extra,
        '-ss',
        String(at),
        '-i',
        decodePath,
        '-t',
        String(dt * n + dt),
        '-an',
        '-sn',
        '-threads',
        '2',
        '-vf',
        vf,
        '-frames:v',
        '1',
        '-q:v',
        '6',
        out,
      ],
      out,
      path.dirname(out),
    )
  const work = chunkSlot(() => (dt >= 1 ? run(['-skip_frame', 'nokey']).catch(() => run([])) : run([]))).finally(() =>
    inFlight.delete(out),
  )
  inFlight.set(out, work)
  return work
}

export async function sendFilmChunk(res, sourcePath, q, decodePath = sourcePath) {
  if (!existsSync(sourcePath)) return res.status(404).json({ error: 'File not found' })
  try {
    const f = await getFilmChunk(sourcePath, q.start, q.step, q.frames, decodePath, parseFilmCrop(q.crop))
    res.setHeader('Cache-Control', 'private, max-age=86400')
    res.sendFile(f)
  } catch (err) {
    log.error({ source: sourcePath, err: err.message }, `${sourcePath}: ${err.message}`)
    res.status(404).json({ error: 'No filmstrip available' })
  }
}

/** Express handler body for a filmstrip: the JPEG, kept by the browser, or a 404. */
export async function sendFilmstrip(res, sourcePath, frames) {
  if (!existsSync(sourcePath)) return res.status(404).json({ error: 'File not found' })
  try {
    const strip = await getFilmstrip(sourcePath, frames)
    res.setHeader('Cache-Control', 'private, max-age=86400')
    res.sendFile(strip)
  } catch (err) {
    log.error({ source: sourcePath, err: err.message }, `${sourcePath}: ${err.message}`)
    res.status(404).json({ error: 'No filmstrip available' })
  }
}
