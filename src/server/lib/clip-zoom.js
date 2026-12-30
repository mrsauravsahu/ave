// Zoom: which part of a clip's picture shows in the box it plays in.
//
// A clip can carry `zoom: { scale, x, y }`. The box (the content container for a
// main-track clip, its own box for a layer) never changes; a bigger scale shows a
// smaller window of the picture in it. `scale` is 1..MAX_ZOOM. `x` and `y` slide
// the window over what the clip has left to show, -1..1 per axis: 0 is centred, -1
// flush left or top. src/ui/src/lib/clip-zoom.ts is the same for the preview, and
// clip-zoom.test.mjs there holds the two together.

export const MAX_ZOOM = 4;
export const FULL_PICTURE = { x: 0, y: 0, width: 1, height: 1 };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** A clip's zoom, clamped, or null when it has none. */
export function zoomOf(clip) {
  const z = clip?.zoom;
  if (!z) return null;
  const scale = clamp(Number(z.scale) || 1, 1, MAX_ZOOM);
  const x = clamp(Number(z.x) || 0, -1, 1);
  const y = clamp(Number(z.y) || 0, -1, 1);
  return scale === 1 && !x && !y ? null : { scale, x, y };
}

/**
 * The window of the picture that shows, as fractions of the picture. `base` is what
 * the clip's crop keeps, `picAspect` the picture's width over height, and `ratio`
 * the shape of the box to fill (null keeps the base's own shape). The window never
 * leaves the base, so a zoom never shows what a crop cut away.
 */
export function pictureWindow(base, picAspect, ratio, zoom) {
  let { width, height } = base;
  if (ratio && picAspect > 0) {
    const shape = (width * picAspect) / height;
    if (shape > ratio) width *= ratio / shape;
    else height *= shape / ratio;
  }
  width /= zoom?.scale ?? 1;
  height /= zoom?.scale ?? 1;
  const r = (v) => Math.round(v * 1e6) / 1e6;
  return {
    x: r(base.x + ((base.width - width) / 2) * (1 + (zoom?.x ?? 0))),
    y: r(base.y + ((base.height - height) / 2) * (1 + (zoom?.y ?? 0))),
    width: r(width),
    height: r(height),
  };
}

/** A short, stable cache-name fragment for a clip's zoom, "" for none. */
export function zoomTag(clip) {
  const z = zoomOf(clip);
  return z ? `_z${z.scale.toFixed(3)}o${z.x.toFixed(3)}x${z.y.toFixed(3)}` : "";
}
