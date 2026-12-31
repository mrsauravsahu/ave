export interface Layout {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Reshape a layer's box (percent of the band) to hold a picture of `aspect`
 * (width over height): the same centre and the same area, shrunk only as far as
 * it takes to stay inside the band. A crop to 9:16 turns a wide box into a tall
 * one, so the cropped picture is not squeezed into the shape it had before.
 * `bandAspect` is the band's own width over height: percent of width and of
 * height are not the same length unless it is 1.
 */
export function fitBoxToAspect(box: Layout, aspect: number, bandAspect: number): Layout {
  if (!(aspect > 0) || !(bandAspect > 0)) return box
  // In units of the band's height: width = percent * bandAspect, height = percent.
  const area = (box.width / 100) * bandAspect * (box.height / 100)
  let h = Math.sqrt(area / aspect)
  let w = aspect * h
  const k = Math.min(1, bandAspect / w, 1 / h)
  w *= k
  h *= k
  const width = (w / bandAspect) * 100
  const height = h * 100
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const r = (v: number) => Math.round(v * 100) / 100
  return {
    x: r(Math.max(0, Math.min(100 - width, cx - width / 2))),
    y: r(Math.max(0, Math.min(100 - height, cy - height / 2))),
    width: r(width),
    height: r(height),
  }
}

/**
 * A box made `width` percent of the band wide, about its own centre. The height
 * follows by the same factor: giving both axes the same percentage instead would
 * turn every box into the band's shape. Both sides stay within 5 to 400 percent.
 */
export function scaleBox(box: Layout, width: number): Layout {
  const min = 5 / Math.min(box.width, box.height)
  const max = 400 / Math.max(box.width, box.height)
  const k = Math.max(min, Math.min(max, width / box.width))
  const w = box.width * k
  const h = box.height * k
  return { x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, width: w, height: h }
}

export interface Region {
  x: number
  y: number
  width: number
  height: number
}

/**
 * A crop trims the edges of what a layer shows and moves nothing else: the picture
 * keeps its scale and its place on the frame, and the box becomes the part kept.
 *
 * `oldRegion` / `newRegion` are the parts of the picture shown before and after, in
 * fractions of it. The old box shows its region "cover" fitted (the picture fills the
 * box, the overflow is cut), which fixes the scale; the new box is the new region
 * at that scale, placed where that part of the picture already was.
 * `pictureAspect` is the picture's width over height, `bandAspect` the band's.
 * Layouts are percent of the band.
 */
export function cropBoxLayout(
  old: Layout,
  oldRegion: Region,
  newRegion: Region,
  pictureAspect: number,
  bandAspect: number,
): Layout {
  if (!(pictureAspect > 0) || !(bandAspect > 0) || !(oldRegion.width > 0) || !(oldRegion.height > 0)) return old
  // Everything in units of the band's height: the band is bandAspect wide and 1 tall.
  const W0 = (old.width / 100) * bandAspect
  const H0 = old.height / 100
  const cx0 = ((old.x + old.width / 2) / 100) * bandAspect
  const cy0 = (old.y + old.height / 2) / 100
  // Units the picture takes per unit of the old region, cover fitted into the old box.
  const scale = Math.max(W0 / (oldRegion.width * pictureAspect), H0 / oldRegion.height)
  const W1 = newRegion.width * pictureAspect * scale
  const H1 = newRegion.height * scale
  const cx1 = cx0 + (newRegion.x + newRegion.width / 2 - (oldRegion.x + oldRegion.width / 2)) * pictureAspect * scale
  const cy1 = cy0 + (newRegion.y + newRegion.height / 2 - (oldRegion.y + oldRegion.height / 2)) * scale
  const r = (v: number) => Math.round(v * 100) / 100
  return {
    x: r(((cx1 - W1 / 2) / bandAspect) * 100),
    y: r((cy1 - H1 / 2) * 100),
    width: r((W1 / bandAspect) * 100),
    height: r(H1 * 100),
  }
}
