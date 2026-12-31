/** A tracked object in the preview: where it is, and how to show it alone on its layer. */

import type { Outline, SourceCrop, TrackSeed, Track } from './api'

/** The frame of the track on screen at second `t`, and the box followed on it. */
export function boxAt(track: Track, t: number) {
  // The frame on screen is the last one at or before `t`, not the nearest one.
  const index = Math.floor((t - track.start) * track.fps + 0.05)
  return { index, box: track.boxes[Math.min(Math.max(index, 0), track.boxes.length - 1)] }
}

/**
 * The outline at second `t` of the source: each seed's own, from its frame on
 * (the first one also before it), moved and scaled with the tracked box.
 */
export function outlineAt(seeds: TrackSeed[], track: Track, t: number): Outline {
  const { index, box } = boxAt(track, t)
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

type Point = [number, number]

/** Twice the signed area of a ring: its sign is the way round it goes. */
const winding = (ring: Point[]) =>
  ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)

function inside([x, y]: Point, ring: Point[]) {
  let within = false
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length]
    if (ay <= y !== by <= y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) within = !within
  })
  return within
}

const at = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`

/** Every point within `reach` of an edge of `ring`: a strip along each edge and a disc on each corner. */
function strips(ring: Point[], reach: number): string {
  const r = reach.toFixed(1)
  return ring
    .map(([x, y], i) => {
      const disc = `M${at(x - reach, y)}A${r} ${r} 0 1 1 ${at(x + reach, y)}A${r} ${r} 0 1 1 ${at(x - reach, y)}Z`
      const [bx, by] = ring[(i + 1) % ring.length]
      const length = Math.hypot(bx - x, by - y)
      if (!length) return disc
      const nx = ((y - by) / length) * reach
      const ny = ((bx - x) / length) * reach
      const corners: Point[] = [
        [x + nx, y + ny],
        [bx + nx, by + ny],
        [bx - nx, by - ny],
        [x - nx, y - ny],
      ]
      if (winding(corners) < 0) corners.reverse()
      return disc + 'M' + corners.map(([cx, cy]) => at(cx, cy)).join('L') + 'Z'
    })
    .join('')
}

/**
 * An outline (fractions of the picture) as an SVG path in px of the box showing
 * it: `region` of the picture, filling the box as object-fit cover does, or
 * stretched onto it. Filled by the nonzero rule: outer rings go one way round
 * and holes the other. With `grow`, it takes in everything within that share of
 * the followed `box`'s short side of an edge, as the render's mask does.
 */
export function pathInBox(
  outline: Outline,
  picture: { width: number; height: number },
  box: { width: number; height: number },
  region: SourceCrop = { x: 0, y: 0, width: 1, height: 1 },
  stretch = false,
  grow?: { share: number; box?: number[] },
): string {
  const seenW = picture.width * region.width
  const seenH = picture.height * region.height
  const scale = Math.max(box.width / seenW, box.height / seenH)
  const w = stretch ? box.width : seenW * scale
  const h = stretch ? box.height : seenH * scale
  const px = (x: number) => (box.width - w) / 2 + ((x - region.x) / region.width) * w
  const py = (y: number) => (box.height - h) / 2 + ((y - region.y) / region.height) * h
  const rings = outline.map((ring) => ring.map(([x, y]): Point => [px(x), py(y)]))
  const reach = grow?.box
    ? grow.share * Math.min((grow.box[2] / region.width) * w, (grow.box[3] / region.height) * h)
    : 0
  return rings
    .map((ring, i) => {
      // A ring inside an odd number of others is a hole.
      const hole = rings.filter((other, j) => j !== i && inside(ring[0], other)).length % 2 === 1
      const turned = winding(ring) < 0 !== hole ? [...ring].reverse() : ring
      const edge = 'M' + turned.map(([x, y]) => at(x, y)).join('L') + 'Z'
      return reach > 0 ? edge + strips(ring, reach) : edge
    })
    .join('')
}

export interface CutoutView {
  /** Null until it has been fetched: nothing of the layer shows till then. */
  cutout: { seeds: TrackSeed[]; track: Track } | null
  /** The part of the picture the layer shows. */
  region: SourceCrop | null
  stretch: boolean
  /** The blur's `area`: how far past the outline the layer shows, percent of the followed box. */
  area: number
  /** An SVG whose `data-shape` paths take the same shape, to draw an outline effect with. */
  line: SVGSVGElement | null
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
    const { cutout, region, stretch, area, line } = current
    const ready = cutout && video.videoWidth
    const outline = ready ? outlineAt(cutout.seeds, cutout.track, video.currentTime) : []
    const path = ready
      ? pathInBox(
          outline,
          { width: video.videoWidth, height: video.videoHeight },
          { width: video.clientWidth, height: video.clientHeight },
          region ?? undefined,
          stretch,
          { share: area / 100, box: boxAt(cutout.track, video.currentTime).box },
        )
      : ''
    // Redrawn too when the element's style was rewritten (a filter changed),
    // which drops the clip, and when the outline's path has only just appeared.
    const shapes = line ? [...line.querySelectorAll('[data-shape]')] : []
    if (path === drawn && video.style.clipPath && shapes.every((shape) => shape.getAttribute('d') === path)) return
    drawn = path
    video.style.clipPath = path ? `path(nonzero, '${path}')` : 'inset(50%)'
    for (const shape of shapes) shape.setAttribute('d', path)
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
