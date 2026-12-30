/** Where what was selected is, at a moment of the tracked stretch. */

import type { Outline, TrackSeed, Track } from './api'

/** How far the blur reaches past what was selected, as the server draws it (lib/tracked-blur.js). */
const MARGIN = 0.05

/**
 * The outline to draw at second `t`: each seed's own, from its frame on (the
 * first one also before it), moved and scaled with the tracked box.
 */
export function outlineAt(seeds: TrackSeed[], track: Track, t: number): Outline {
  const index = Math.round((t - track.start) * track.fps)
  const box = track.boxes[Math.min(Math.max(index, 0), track.boxes.length - 1)]
  const ordered = [...seeds].sort((a, b) => a.t - b.t)
  const seed = ordered.findLast((s) => s.t <= t + 0.5 / track.fps) ?? ordered[0]
  if (!box || !seed?.outline) return []
  const [x, y, w, h] = box
  const grow = 1 + 2 * MARGIN
  const carry = (v: number, from: number, size: number, to: number, toSize: number) =>
    to + toSize / 2 + ((v - from) / size - 0.5) * grow * toSize
  return seed.outline.map((ring) =>
    ring.map(([px, py]) => [carry(px, seed.x, seed.w, x, w), carry(py, seed.y, seed.h, y, h)]),
  )
}
