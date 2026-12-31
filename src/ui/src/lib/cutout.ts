/** A tracked object in the preview: where it is, and how to show it alone on its layer. */

import type { Outline, SourceCrop, TrackSeed, Track } from './api'

/**
 * The outline at second `t` of the source: each seed's own, from its frame on
 * (the first one also before it), moved and scaled with the tracked box.
 */
export function outlineAt(seeds: TrackSeed[], track: Track, t: number): Outline {
  // The frame on screen is the last one at or before `t`, not the nearest one.
  const index = Math.floor((t - track.start) * track.fps + 0.05)
  const box = track.boxes[Math.min(Math.max(index, 0), track.boxes.length - 1)]
  const ordered = [...seeds].sort((a, b) => a.t - b.t)
  // The seed whose frame is this one or the latest before it.
  const seed = ordered.findLast((s) => Math.floor((s.t - track.start) * track.fps + 0.05) <= index) ?? ordered[0]
  if (!box || !seed?.outline) return []
  const [x, y, w, h] = box
  const carry = (v: number, from: number, size: number, to: number, toSize: number) => to + ((v - from) / size) * toSize
  return seed.outline.map((ring) =>
    ring.map(([px, py]) => [carry(px, seed.x, seed.w, x, w), carry(py, seed.y, seed.h, y, h)]),
  )
}

/**
 * An outline (fractions of the picture) as an SVG path in px of the box showing
 * it: `region` of the picture, filling the box as object-fit cover does, or
 * stretched onto it.
 */
export function pathInBox(
  outline: Outline,
  picture: { width: number; height: number },
  box: { width: number; height: number },
  region: SourceCrop = { x: 0, y: 0, width: 1, height: 1 },
  stretch = false,
): string {
  const seenW = picture.width * region.width
  const seenH = picture.height * region.height
  const scale = Math.max(box.width / seenW, box.height / seenH)
  const w = stretch ? box.width : seenW * scale
  const h = stretch ? box.height : seenH * scale
  const px = (x: number) => ((box.width - w) / 2 + ((x - region.x) / region.width) * w).toFixed(1)
  const py = (y: number) => ((box.height - h) / 2 + ((y - region.y) / region.height) * h).toFixed(1)
  return outline.map((ring) => 'M' + ring.map(([x, y]) => `${px(x)} ${py(y)}`).join('L') + 'Z').join('')
}

export interface CutoutView {
  /** Null until it has been fetched: nothing of the layer shows till then. */
  cutout: { seeds: TrackSeed[]; track: Track } | null
  /** The part of the picture the layer shows. */
  region: SourceCrop | null
  stretch: boolean
  /** An SVG path to give the same shape, to draw an outline effect with. */
  line: SVGPathElement | null
}

/**
 * Show a layer's <video> as the tracked object alone: clip it, on every frame,
 * to the outline at the time it is showing.
 */
export function cutoutVideo(video: HTMLVideoElement, view: CutoutView) {
  let current = view
  let drawn = ''
  let frame = requestAnimationFrame(function tick() {
    frame = requestAnimationFrame(tick)
    const { cutout, region, stretch, line } = current
    const ready = cutout && video.videoWidth
    const outline = ready ? outlineAt(cutout.seeds, cutout.track, video.currentTime) : []
    const path = ready
      ? pathInBox(
          outline,
          { width: video.videoWidth, height: video.videoHeight },
          { width: video.clientWidth, height: video.clientHeight },
          region ?? undefined,
          stretch,
        )
      : ''
    // Redrawn too when the element's style was rewritten (a filter changed),
    // which drops the clip, and when the outline's path has only just appeared.
    if (path === drawn && video.style.clipPath && (!line || line.getAttribute('d') === path)) return
    drawn = path
    video.style.clipPath = path ? `path(evenodd, '${path}')` : 'inset(50%)'
    if (line) line.setAttribute('d', path)
  })
  video.style.clipPath = 'inset(50%)'
  return {
    update(next: CutoutView) {
      current = next
    },
    destroy() {
      cancelAnimationFrame(frame)
      video.style.clipPath = ''
    },
  }
}
