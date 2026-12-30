// What a tracking request may ask for, and what the copy it makes is called.

import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'

/** The longest stretch one job may track, seconds: it runs on home hardware. */
export const maxSeconds = () => Number(process.env.AVE_TRACK_MAX_SECONDS) || 30

export const VIDEO_RE = /\.(mp4|mov|avi|mkv|webm)$/i
const MAX_SEEDS = 20

/** The request as a job's settings, or `{ error }` saying what is wrong with it. */
export function readRequest(body, publicDir) {
  const { source, blur = 30, shape = 'rect' } = body ?? {}
  if (typeof source !== 'string' || source !== path.basename(source) || !VIDEO_RE.test(source))
    return { error: 'source must be the name of a video in the project' }
  if (!existsSync(path.join(publicDir, source))) return { error: `no video called ${source}` }
  const start = Number(body.start)
  const end = Number(body.end)
  if (!(start >= 0) || !(end > start)) return { error: 'start and end must be seconds of the video, start first' }
  // Half a frame of slack, so a stretch trimmed to the cap is not refused.
  if (end - start > maxSeconds() + 0.02)
    return {
      error: `Tracking is capped at ${maxSeconds()} s (AVE_TRACK_MAX_SECONDS). Pick a shorter stretch.`,
    }
  const seeds = Array.isArray(body.seeds) ? body.seeds : []
  const fraction = (v) => Number.isFinite(v) && v >= 0 && v <= 1
  const ok = (s) => s?.t >= start && s.t <= end && [s.x, s.y].every(fraction) && s.w > 0 && s.h > 0
  if (!seeds.length || seeds.length > MAX_SEEDS || !seeds.every(ok))
    return { error: `seeds must be 1 to ${MAX_SEEDS} boxes { t, x, y, w, h } inside start..end` }
  return {
    source,
    start,
    end,
    seeds: seeds.map(({ t, x, y, w, h }) => ({ t, x, y, w, h })),
    blur: Math.min(100, Math.max(1, Number(blur) || 30)),
    shape: shape === 'ellipse' ? 'ellipse' : 'rect',
  }
}

/** The copy's name: the same request on the same file makes the same copy. */
export function copyName(request, mtimeMs) {
  const hash = createHash('sha1')
    .update(JSON.stringify([request, mtimeMs]))
    .digest('hex')
  const base = request.source.replace(VIDEO_RE, '').replace(/\.tracked-[0-9a-f]{8}$/, '')
  return `${base}.tracked-${hash.slice(0, 8)}.mp4`
}
