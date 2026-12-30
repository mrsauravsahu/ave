/**
 * The maths of a crop box dragged over a picture. Every number is a fraction
 * (0..1) of the picture, so the box does not care how big the picture is on
 * screen. Shared by the source crop modal and the clip's Crop tab.
 */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** Smallest side a box may have, as a fraction of the picture. */
export const MIN_SIDE = 0.05

export type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
export const HANDLES: Exclude<Handle, 'move'>[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

/**
 * Resize keeping the box's shape from the start of the drag. Fractions of the
 * picture scale both axes by the same factor s, so the pixel aspect ratio is
 * kept whatever the picture's own. A corner is anchored at the opposite corner;
 * an edge handle grows the other axis about the box centre. `width`/`height` are
 * the free (unlocked) result, used to pick the scale.
 */
export function lockAspect(start: Box, handle: Exclude<Handle, 'move'>, width: number, height: number): Box {
  const hasW = handle.includes('w'),
    hasE = handle.includes('e')
  const hasN = handle.includes('n'),
    hasS = handle.includes('s')
  const cx = start.x + start.width / 2,
    cy = start.y + start.height / 2
  // Room to grow on each axis: toward the dragged edge, or both ways from the centre.
  const maxW = hasW ? start.x + start.width : hasE ? 1 - start.x : 2 * Math.min(cx, 1 - cx)
  const maxH = hasN ? start.y + start.height : hasS ? 1 - start.y : 2 * Math.min(cy, 1 - cy)
  let s: number
  if (hasW || hasE) s = hasN || hasS ? Math.max(width / start.width, height / start.height) : width / start.width
  else s = height / start.height
  const lo = Math.max(MIN_SIDE / start.width, MIN_SIDE / start.height)
  const hi = Math.min(maxW / start.width, maxH / start.height)
  s = Math.max(Math.min(s, hi), Math.min(lo, hi))
  const w = start.width * s,
    h = start.height * s
  return {
    x: hasW ? start.x + start.width - w : hasE ? start.x : cx - w / 2,
    y: hasN ? start.y + start.height - h : hasS ? start.y : cy - h / 2,
    width: w,
    height: h,
  }
}

/**
 * The box drawn by dragging from one point to another, in fractions of the
 * picture: kept inside it, and at least `min` on each side.
 */
export function boxBetween(from: { x: number; y: number }, to: { x: number; y: number }, min = MIN_SIDE): Box {
  const inside = (v: number) => Math.min(Math.max(v, 0), 1)
  const side = (a: number, b: number) => {
    const size = Math.max(Math.abs(inside(a) - inside(b)), min)
    return { at: Math.min(inside(a), inside(b), 1 - size), size }
  }
  const across = side(from.x, to.x)
  const down = side(from.y, to.y)
  return { x: across.at, y: down.at, width: across.size, height: down.size }
}

/**
 * The box after dragging `handle` by (dx, dy), in fractions of the picture.
 * 'move' slides the whole box; the others move one or two edges, to no less than
 * `min` a side. `lock` keeps the shape it had when the drag started.
 */
export function dragBox(start: Box, handle: Handle, dx: number, dy: number, lock: boolean, min = MIN_SIDE): Box {
  let { x, y, width, height } = start
  if (handle === 'move') {
    x = Math.min(Math.max(start.x + dx, 0), 1 - width)
    y = Math.min(Math.max(start.y + dy, 0), 1 - height)
    return { x, y, width, height }
  }
  if (handle.includes('w')) {
    x = Math.min(Math.max(start.x + dx, 0), start.x + start.width - min)
    width = start.x + start.width - x
  }
  if (handle.includes('e')) width = Math.min(Math.max(start.width + dx, min), 1 - start.x)
  if (handle.includes('n')) {
    y = Math.min(Math.max(start.y + dy, 0), start.y + start.height - min)
    height = start.y + start.height - y
  }
  if (handle.includes('s')) height = Math.min(Math.max(start.height + dy, min), 1 - start.y)
  return lock ? lockAspect(start, handle, width, height) : { x, y, width, height }
}

/**
 * The biggest box of a ratio (width / height, in pixels) a picture holds, slid
 * by an offset on each axis: -1 flush to the left/top, 0 centred, +1 flush to
 * the right/bottom. The same box the render cuts for a preset ratio
 * (server cropBox), as fractions of the picture.
 */
export function maxBox(ratio: number, picW: number, picH: number, offX = 0, offY = 0): Box {
  if (!ratio || !picW || !picH) return { x: 0, y: 0, width: 1, height: 1 }
  const wantH = picW / ratio
  const shrink = Math.min(1, picH / wantH)
  const width = shrink
  const height = Math.min(1, (wantH * shrink) / picH)
  const slideX = (1 - width) / 2,
    slideY = (1 - height) / 2
  return { x: slideX + offX * slideX, y: slideY + offY * slideY, width, height }
}

/** Where a max-size box sits, as the -1..1 offsets maxBox takes; 0 on an axis with no slack. */
export function boxOffsets(box: Box): { x: number; y: number } {
  const sx = (1 - box.width) / 2,
    sy = (1 - box.height) / 2
  const clamp = (v: number) => Math.max(-1, Math.min(1, v))
  return { x: sx > 1e-6 ? clamp((box.x - sx) / sx) : 0, y: sy > 1e-6 ? clamp((box.y - sy) / sy) : 0 }
}

/** The box's own shape in pixels (width / height) on a picture of the given size. */
export function pixelAspect(box: Box, picW: number, picH: number): number {
  return (box.width * picW) / Math.max(1e-9, box.height * picH)
}

/** The preset whose ratio is closest to `aspect`, comparing on a log scale. */
export function nearestRatio(aspect: number, presets: Record<string, number>): string | null {
  let best: string | null = null
  let gap = Infinity
  for (const [name, r] of Object.entries(presets)) {
    const g = Math.abs(Math.log(aspect / r))
    if (g < gap) {
      gap = g
      best = name
    }
  }
  return best
}

/** Whether two boxes are the same to within a hair. */
export function sameBox(a: Box, b: Box, eps = 0.003): boolean {
  return (
    Math.abs(a.x - b.x) < eps &&
    Math.abs(a.y - b.y) < eps &&
    Math.abs(a.width - b.width) < eps &&
    Math.abs(a.height - b.height) < eps
  )
}
