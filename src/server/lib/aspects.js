// The clips' aspect ratio, as a project setting.
//
// The video sits in a band (the content container) centred in the output frame, so
// titles and captions can use the space above and below it. Each clip is
// centre-cropped to the band's ratio before it is scaled into it, so footage shot
// at a different ratio fills the band instead of being stretched into it.

export const FRAME_W = 2160;
export const FRAME_H = 3840;

const RATIOS = {
  "9:16": { ratio: 9 / 16, label: "9:16 — Portrait", frame: { width: FRAME_W, height: FRAME_H } },
  "4:5": { ratio: 4 / 5, label: "4:5 — Instagram Post", frame: { width: 2160, height: 2700 } },
  "1:1": { ratio: 1, label: "1:1 — Square", frame: { width: 2160, height: 2160 } },
  "4:3": { ratio: 4 / 3, label: "4:3 — Classic", frame: { width: 2880, height: 2160 } },
  "16:9": { ratio: 16 / 9, label: "16:9 — Landscape", frame: { width: 3840, height: 2160 } },
};

/**
 * What an edit can render at: the aspect ratio (the file's shape) and the content
 * container (the box the video sits in, always the frame's full width), as one key.
 * "9:16" has the container the same as the aspect ratio; "4:3-in-9:16" is a 4:3
 * container in a 9:16 file, black above and below. Only containers wider than the
 * frame exist, as only those fill its width. `ratio` is the container's; `frame` is
 * set only when there is a container of its own. src/ui/src/lib/aspects.ts is the same
 * list for the pickers.
 */
export const ASPECTS = Object.fromEntries(
  Object.entries(RATIOS).flatMap(([frame, f]) => [
    [frame, { ratio: f.ratio, label: f.label }],
    ...Object.entries(RATIOS)
      .filter(([, c]) => c.ratio > f.ratio)
      .map(([box, c]) => [`${box}-in-${frame}`, { ratio: c.ratio, label: `${box} in ${frame}`, frame: f.frame }]),
  ])
);

/**
 * Output frame for a project ratio. The frame is the largest 4K-safe box of
 * that ratio, so a 16:9 edit renders as a true 16:9 file (3840x2160), not as a
 * vertical canvas with black bars.
 */
export function outputFrameFor(aspect) {
  if (ASPECTS[aspect]?.frame) return ASPECTS[aspect].frame;
  return RATIOS[aspect]?.frame ?? { width: FRAME_W, height: FRAME_H };
}

/**
 * The band the picture fills on `outputFrameFor`'s frame. It is the whole frame,
 * unless the ratio sits in a frame of another shape.
 */
export function outputBandFor(aspect) {
  if (ASPECTS[aspect]?.frame) return bandFor(aspect);
  const f = outputFrameFor(aspect);
  return { top: 0, left: 0, width: f.width, height: f.height };
}

/**
 * The band a project renders into when it has not chosen a ratio. The editor
 * offers 9:16 first and the output canvas is already 9:16, so an unset ratio
 * means 9:16 rather than the old hard-coded 2:1 strip it used to fall back to.
 * That old strip is what made a square clip look half-width: a 1:1 box can
 * never fill a 2:1 band.
 */
export const DEFAULT_ASPECT = "9:16";

/**
 * A stored ratio, or the default when the project has not chosen one. The
 * pre-consolidation shape kept it at ave.json's top level, so that is still
 * accepted — readAve folds it into settings, but callers may pass raw JSON.
 * Never returns null: an unset ratio is a real choice (9:16), not an absence,
 * so callers do not each have to invent the same fallback.
 */
export function readAspect(ave) {
  const aspect = ave?.settings?.aspectRatio ?? ave?.aspectRatio;
  return Object.hasOwn(ASPECTS, aspect) ? aspect : DEFAULT_ASPECT;
}

/**
 * The largest box of `aspect` that fits its frame (9:16 when it names none),
 * centred vertically. An
 * unknown ratio falls back to the default rather than a separate legacy band,
 * so the band and the reported ratio always name the same shape.
 */
export function bandFor(aspect) {
  const ratio = ASPECTS[aspect]?.ratio ?? ASPECTS[DEFAULT_ASPECT].ratio;
  const makeEven = (n) => Math.max(2, n - (n % 2));
  const frame = ASPECTS[aspect]?.frame ?? { width: FRAME_W, height: FRAME_H };
  let width = frame.width;
  let height = Math.round(width / ratio);
  if (height > frame.height) {
    height = frame.height;
    width = Math.round(height * ratio);
  }
  width = makeEven(width);
  height = makeEven(height);
  return { top: Math.round((frame.height - height) / 2), left: 0, width, height };
}

/**
 * Centre-crop size that turns a `sw`x`sh` frame into `aspect`, or null when it
 * already matches. Absolute source pixels, so it can be written straight into
 * an MLT crop filter.
 */
export function cropFor(sw, sh, aspect) {
  const ratio = ASPECTS[aspect]?.ratio;
  if (!ratio || !sw || !sh) return null;
  const source = sw / sh;
  if (Math.abs(source - ratio) < 0.001) return null;
  return source > ratio
    ? { width: Math.round(sh * ratio), height: sh } // too wide: trim the sides
    : { width: sw, height: Math.round(sw / ratio) }; // too tall: trim top and bottom
}
