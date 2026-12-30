// A layout is percent of the project band, so its shape in pixels follows the
// band's shape. When the project ratio changes the band changes shape, and a
// box left as-is is stretched with it (a 16:9 layer turned into a tall sliver).
// Re-fit the box instead: same pixel shape, same centre (as a fraction of the
// band), scaled by the one factor that keeps the band's content inside it.

export interface Box {
  x: number
  y: number
  width: number
  height: number
}
export interface Size {
  width: number
  height: number
}

export function relayout(l: Box, from: Size, to: Size): Box {
  const s = Math.min(to.width / from.width, to.height / from.height)
  const w = (((l.width / 100) * from.width * s) / to.width) * 100
  const h = (((l.height / 100) * from.height * s) / to.height) * 100
  const cx = l.x + l.width / 2
  const cy = l.y + l.height / 2
  const r = (n: number) => Math.round(n * 100) / 100
  return { x: r(cx - w / 2), y: r(cy - h / 2), width: r(w), height: r(h) }
}

/**
 * Drop the bars instead of re-fitting: the centre strip of the old band that is
 * the new band's shape becomes the whole new band. A 9:16 picture centred in a
 * 16:9 band (31.64% wide, bars either side) turns into a full 9:16 band, with
 * every box in it where it was and bars gone. Only for a narrower new band
 * (wider ones have no strip to keep): the box is then re-fitted instead.
 */
export function cropBars(l: Box, from: Size, to: Size): Box {
  const fr = from.width / from.height,
    tr = to.width / to.height
  if (tr >= fr) return relayout(l, from, to)
  const k = tr / fr // the strip's width, as a fraction of the old band
  const left = ((1 - k) / 2) * 100
  const r = (n: number) => Math.round(n * 100) / 100
  return { x: r((l.x - left) / k), y: l.y, width: r(l.width / k), height: l.height }
}
