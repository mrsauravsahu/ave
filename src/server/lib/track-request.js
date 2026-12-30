// What selecting and tracking requests may ask for.

import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Cores and memory to spare: the tracker holds every frame of the stretch while it works. */
const capable = () => {
  // In a container `totalmem` is the host's; the limit is what gets the process killed.
  const memory = Math.min(os.totalmem(), process.constrainedMemory() || Infinity)
  return os.availableParallelism() >= 8 && memory >= 15 * 1024 ** 3
}

/** The longest stretch one job may track, seconds: longer where the machine can take it. */
export const maxSeconds = () => Number(process.env.AVE_TRACK_MAX_SECONDS) || (capable() ? 300 : 30)

/**
 * Stretches up to this long are outlined again frame by frame after tracking; 0
 * turns that off.
 */
export const outlineMaxSeconds = () => Number(process.env.AVE_OUTLINE_MAX_SECONDS || 10)
/** Which frames: every Nth. 1 is every frame, and five times as slow as 5. */
export const outlineEvery = () => Math.max(Math.round(Number(process.env.AVE_OUTLINE_EVERY) || 5), 1)

export const VIDEO_RE = /\.(mp4|mov|avi|mkv|webm)$/i
const MAX_SEEDS = 20
const MAX_RINGS = 8
const MAX_RING_POINTS = 400

const fraction = (v) => Number.isFinite(v) && v >= 0 && v <= 1
const isPath = (p, most) =>
  Array.isArray(p) && p.length >= 3 && p.length <= most && p.every((q) => q?.length === 2 && q.every(fraction))
/** An outline as `scripts/outline.py` makes it: rings of [x, y] fractions. */
const isOutline = (o) => Array.isArray(o) && o.length <= MAX_RINGS && o.every((ring) => isPath(ring, MAX_RING_POINTS))

/** The box around an outline. */
function boundsOf(outline) {
  const points = outline.flat()
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

function sourceError(source, publicDir) {
  if (typeof source !== 'string' || source !== path.basename(source) || !VIDEO_RE.test(source))
    return 'source must be the name of a video in the project'
  if (!existsSync(path.join(publicDir, source))) return `no video called ${source}`
  return ''
}

/** One selection step, or `{ error }` saying what is wrong with it. */
export function readSelection(body, publicDir) {
  const { source, t, add = true, point, loop, outline = [] } = body ?? {}
  const wrong = sourceError(source, publicDir)
  if (wrong) return { error: wrong }
  if (!(Number(t) >= 0)) return { error: 't must be a second of the video' }
  const tap = point?.length === 2 && point.every(fraction)
  if (tap === isPath(loop, MAX_RING_POINTS * 5)) return { error: 'give a point [x, y] or a loop of them, in fractions' }
  if (!isOutline(outline)) return { error: 'outline must be the rings of an earlier selection' }
  // A long finger trail says no more than a shorter one.
  const step = loop ? Math.ceil(loop.length / MAX_RING_POINTS) : 1
  const prompt = tap ? { point } : { loop: loop.filter((_, i) => i % step === 0) }
  return { source, t: Number(t), add: add !== false, outline, ...prompt }
}

/** The request as a job's settings, or `{ error }` saying what is wrong with it. */
export function readRequest(body, publicDir) {
  const { source } = body ?? {}
  const wrong = sourceError(source, publicDir)
  if (wrong) return { error: wrong }
  const start = Number(body.start)
  const end = Number(body.end)
  if (!(start >= 0) || !(end > start)) return { error: 'start and end must be seconds of the video, start first' }
  // Half a frame of slack, so a stretch trimmed to the cap is not refused.
  if (end - start > maxSeconds() + 0.02)
    return {
      error: `Tracking is capped at ${maxSeconds()} s (AVE_TRACK_MAX_SECONDS). Pick a shorter stretch.`,
    }
  const given = Array.isArray(body.seeds) ? body.seeds : []
  const ok = (s) => s?.t >= start && s.t <= end && isOutline(s.outline) && s.outline.length > 0
  if (!given.length || given.length > MAX_SEEDS || !given.every(ok))
    return { error: `seeds must be 1 to ${MAX_SEEDS} selections { t, outline } inside start..end` }
  // The tracker follows the box around each outline.
  const seeds = given.map(({ t, outline }) => ({ t, ...boundsOf(outline), outline }))
  return { source, start, end, seeds }
}
