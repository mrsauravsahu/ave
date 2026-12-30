import type { EditorClip } from './api'
import { clipLen } from './clip-speed.ts'

// Whole-layer edits on the clip list: close a video layer's gaps, delete a layer.

const EPS = 1e-3
const r3 = (t: number) => Math.round(t * 1000) / 1000
const trackOf = (c: EditorClip) => c.track ?? 0
const spanOf = (c: EditorClip): [number, number] => {
  const start = c.assembledInTime ?? 0
  return [start, c.assembledOutTime ?? start + clipLen(c)]
}

/**
 * Close every empty gap on one video layer. Only that layer's clips move: the main
 * track closes up to 0:00, a layer to its first clip. The same list comes back when
 * there is nothing to close, so doing it again changes nothing.
 */
export function closeGaps(clips: EditorClip[], track: number): EditorClip[] {
  if (track === 0) {
    if (!clips.some((c) => trackOf(c) === 0 && (c.gapBefore ?? 0) > EPS)) return clips
    return clips.map((c) => {
      if (trackOf(c) !== 0 || c.gapBefore === undefined) return c
      const { gapBefore: _, ...rest } = c
      return rest
    })
  }
  const moved = new Map<string, EditorClip>()
  let gone = 0
  let end: number | null = null
  const onLayer = clips
    .filter((c) => trackOf(c) === track)
    .map((c) => ({ c, span: spanOf(c) }))
    .sort((a, b) => a.span[0] - b.span[0])
  for (const {
    c,
    span: [a, b],
  } of onLayer) {
    if (end !== null && a - end > EPS) gone += a - end
    end = Math.max(end ?? b, b)
    if (gone) moved.set(c.id, { ...c, assembledInTime: r3(a - gone), assembledOutTime: r3(b - gone) })
  }
  return moved.size ? clips.map((c) => moved.get(c.id) ?? c) : clips
}

/** Where a layer ends up once `gone` is deleted; null for the deleted one. The main track always stays. */
export const trackWithout =
  (gone: number) =>
  (track: number): number | null =>
    gone === 0 ? track : track === gone ? null : track > gone ? track - 1 : track

/**
 * Delete a video layer: its clips go, the layers above come down one, and references
 * that showed it go too, having nothing left to show. The main track is only emptied.
 */
export function deleteVideoLayer(clips: EditorClip[], gone: number): EditorClip[] {
  const to = trackWithout(gone)
  return clips
    .filter((c) => trackOf(c) !== gone && c.reference?.track !== gone)
    .map((c) => {
      const track = to(trackOf(c))!
      const shows = c.reference ? to(c.reference.track)! : 0
      if (track === trackOf(c) && (!c.reference || shows === c.reference.track)) return c
      return { ...c, track, ...(c.reference ? { reference: { track: shows } } : {}) }
    })
}
