import type { ClipLayout } from '$lib/api'

/**
 * The biggest box of a picture's own shape that fits inside the output frame,
 * centred, as percentages of the frame (what a clip's `layout` takes). A picture
 * wider than the frame fills its width; a taller one fills its height. Unknown
 * sizes (0) fill the whole frame.
 */
export function containLayout(mediaWidth: number, mediaHeight: number, frameAspect: number): ClipLayout {
  if (!mediaWidth || !mediaHeight || !frameAspect) return { x: 0, y: 0, width: 100, height: 100 }
  const media = mediaWidth / mediaHeight
  const r = (n: number) => Math.round(n * 100) / 100
  if (media >= frameAspect) {
    const height = (100 * frameAspect) / media
    return { x: 0, y: r((100 - height) / 2), width: 100, height: r(height) }
  }
  const width = (100 * media) / frameAspect
  return { x: r((100 - width) / 2), y: 0, width: r(width), height: 100 }
}
