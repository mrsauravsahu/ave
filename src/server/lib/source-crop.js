// Per-source crop.
//
// A source can carry a crop rectangle in ave.json, under
// `sourceCrops: { "<file in public/>": { x, y, width, height } }`, every value
// a fraction (0..1) of the source's frame. It is how a black border, a
// letterboxed recording or an unwanted corner of a screencast is cut away once
// for every clip of that source.
//
// The file in public/ is never touched. The crop is applied wherever the
// source is read: as the first step of the one ffmpeg pass the render already
// makes per source (retime, band framing or layer cover; see routes/editor.js),
// and with CSS object-view-box / a canvas source rect in the editor preview.
// Everything downstream then treats the cropped picture as the source.

/** Smallest side a crop may have, as a fraction of the frame. */
const MIN_SIDE = 0.05;

/**
 * Clean a crop into `{ x, y, width, height }` fractions inside the frame, or
 * null when it is missing, malformed, or covers the whole frame (no crop).
 */
export function normalizeSourceCrop(c) {
  if (!c || typeof c !== "object") return null;
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
  let x = n(c.x), y = n(c.y), width = n(c.width), height = n(c.height);
  if ([x, y, width, height].some(Number.isNaN)) return null;
  x = Math.min(Math.max(x, 0), 1 - MIN_SIDE);
  y = Math.min(Math.max(y, 0), 1 - MIN_SIDE);
  width = Math.min(Math.max(width, MIN_SIDE), 1 - x);
  height = Math.min(Math.max(height, MIN_SIDE), 1 - y);
  const round = (v) => Math.round(v * 1e4) / 1e4;
  const out = { x: round(x), y: round(y), width: round(width), height: round(height) };
  if (out.x === 0 && out.y === 0 && out.width === 1 && out.height === 1) return null;
  return out;
}

/** The crop of `file` in this project's ave.json, or null. */
export function sourceCropOf(ave, file) {
  return normalizeSourceCrop(ave?.sourceCrops?.[file]);
}

/**
 * The crop in a source's own pixels, even-sized and even-placed for x264's
 * 4:2:0 chroma. Null when there is no crop or the size is unknown.
 */
export function sourceCropPixels(crop, width, height) {
  if (!crop || !width || !height) return null;
  const even = (v) => Math.max(0, Math.floor(v / 2) * 2);
  const x = even(crop.x * width);
  const y = even(crop.y * height);
  const w = Math.max(2, Math.min(even(crop.width * width), even(width - x)));
  const h = Math.max(2, Math.min(even(crop.height * height), even(height - y)));
  return { x, y, width: w, height: h };
}

/** The ffmpeg filter for a pixel crop, with a trailing comma, or "" for none. */
export function sourceCropFilter(px) {
  return px ? `crop=${px.width}:${px.height}:${px.x}:${px.y},` : "";
}

/** A cache-name fragment that tells a cropped bake from an uncropped one. */
export function sourceCropTag(px) {
  return px ? `_sc${px.x}-${px.y}-${px.width}x${px.height}` : "";
}
