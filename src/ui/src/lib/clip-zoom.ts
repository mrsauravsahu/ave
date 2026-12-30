// Zoom: which part of a clip's picture shows in the box it plays in. The same
// maths as src/server/lib/clip-zoom.js, which says how it works; clip-zoom.test.mjs
// holds the two together.
export interface ClipZoom {
  /** 1 (the whole box's worth of picture) to MAX_ZOOM. */
  scale: number
  /** Where the window sits, -1..1 of the room it has on each axis. 0 = centred. */
  x: number
  y: number
}
interface Region {
  x: number
  y: number
  width: number
  height: number
}

export const MAX_ZOOM = 4
export const FULL_PICTURE: Region = { x: 0, y: 0, width: 1, height: 1 }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** A clip's zoom, clamped, or null when it has none. */
export function zoomOf(clip: { zoom?: Partial<ClipZoom> } | null | undefined): ClipZoom | null {
  const z = clip?.zoom
  if (!z) return null
  const scale = clamp(Number(z.scale) || 1, 1, MAX_ZOOM)
  const x = clamp(Number(z.x) || 0, -1, 1)
  const y = clamp(Number(z.y) || 0, -1, 1)
  return scale === 1 && !x && !y ? null : { scale, x, y }
}

/** The window of the picture that shows, as fractions of the picture. */
export function pictureWindow(base: Region, picAspect: number, ratio: number | null, zoom: ClipZoom | null): Region {
  let { width, height } = base
  if (ratio && picAspect > 0) {
    const shape = (width * picAspect) / height
    if (shape > ratio) width *= ratio / shape
    else height *= shape / ratio
  }
  width /= zoom?.scale ?? 1
  height /= zoom?.scale ?? 1
  const r = (v: number) => Math.round(v * 1e6) / 1e6
  return {
    x: r(base.x + ((base.width - width) / 2) * (1 + (zoom?.x ?? 0))),
    y: r(base.y + ((base.height - height) / 2) * (1 + (zoom?.y ?? 0))),
    width: r(width),
    height: r(height),
  }
}

/**
 * The zoom after the picture is dragged by (dx, dy), in fractions of the box it
 * fills. `base` and `window` are as above. The picture follows the finger; an axis
 * with no room to move stays put.
 */
export function panBy(start: ClipZoom, base: Region, window: Region, dx: number, dy: number): ClipZoom {
  const slide = (at: number, d: number, size: number, room: number) =>
    room > 1e-4 ? Math.round(clamp(at - (d * size) / (room / 2), -1, 1) * 1000) / 1000 : at
  return {
    scale: start.scale,
    x: slide(start.x, dx, window.width, base.width - window.width),
    y: slide(start.y, dy, window.height, base.height - window.height),
  }
}
