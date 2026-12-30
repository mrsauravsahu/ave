// Pulls stills out of a source video so the vision model can look at the
// footage. One ffmpeg per frame, each with an input seek: the timestamps are
// exact, and sampling a 95s 4K clip costs a handful of seeks instead of a full
// decode.
//
// Frames are downscaled before they leave here — a 448px JPEG is a few hundred
// tokens, a full-res one would be thousands, and the model only needs to
// recognise a scene, not read a license plate.
//
// When the source is wider or taller than the project's clip ratio, the stills
// are centre-cropped to it first, so the vision model sees exactly the framing
// the renderer will show — it judges the shot that survives the crop, not the
// whole source frame.

import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileP = promisify(execFile)

/** "4:3" -> 1.333333. Null when the ratio cannot be parsed. */
function ratioOf(aspect) {
  if (typeof aspect !== 'string') return null
  // The picture's ratio: "4:3-in-9:16" is a 4:3 picture in a taller file.
  const [w, h] = aspect.split('-in-')[0].split(':').map(Number)
  if (!(Number.isFinite(w) && Number.isFinite(h) && h > 0)) return null
  return w / h
}

/** ffmpeg crop expression that centre-crops any frame to a target ratio. */
function cropFilter(aspect) {
  const r = ratioOf(aspect).toFixed(6)
  return `crop=min(iw\\,ih*${r}):min(ih\\,iw/${r})`
}

/**
 * Extract one frame every `interval` seconds.
 *
 * Returns `{ frames, cleanup }` — `frames` is `[{ t, b64 }]`, `cleanup` deletes
 * the scratch directory. Callers must call it (a `finally`).
 */
export async function extractFrames(
  file,
  { duration = 0, interval = 4, width = 448, max = 40, aspect = null, times = null } = {},
) {
  const dir = mkdtempSync(path.join(tmpdir(), 'genai-frames-'))
  const frames = []
  const end = Math.max(duration, 0.001)
  const vf = aspect ? `${cropFilter(aspect)},scale=${width}:-2` : `scale=${width}:-2`
  // `times` reads exactly those seconds instead of one every `interval`: a long
  // ride is read at its candidate moments, not at its first 40 x 4 seconds.
  const at = Array.isArray(times) ? times.slice(0, max) : []
  if (!at.length) for (let t = 0; t < end && at.length < max; t += interval) at.push(t)
  try {
    for (const t of at) {
      const out = path.join(dir, `f${String(frames.length).padStart(3, '0')}.jpg`)
      try {
        await execFileP('ffmpeg', [
          '-v',
          'error',
          '-y',
          '-ss',
          String(t),
          '-i',
          file,
          '-frames:v',
          '1',
          '-vf',
          vf,
          // 10-bit sources reach the mjpeg encoder as non-full-range YUV, which
          // this ffmpeg build rejects; forcing full-range 8-bit keeps extraction
          // from silently dropping every frame of a 4K HDR clip.
          '-pix_fmt',
          'yuvj420p',
          '-q:v',
          '5',
          out,
        ])
      } catch {
        continue // a seek past the tail, or a codec ffmpeg cannot open — skip it
      }
      frames.push({ t: Math.round(t * 10) / 10, b64: readFileSync(out).toString('base64') })
    }
  } catch (err) {
    rmSync(dir, { recursive: true, force: true })
    throw err
  }
  return { frames, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}
