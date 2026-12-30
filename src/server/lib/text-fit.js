// Text must stay inside the aspect ratio the video was asked for. MLT's
// dynamictext neither wraps nor clips: a title wider than a 9:16 picture runs
// off both sides of it. So an overlay's size is shrunk until its longest line
// fits the allowed width. No font metrics here, so the width is estimated at
// AVERAGE_EM of the font size per character (a wide sans measured ~0.55-0.6).
// src/ui/src/lib/text-fit.ts is the same function, for the preview.

export const AVERAGE_EM = 0.6
export const SIDE_MARGIN = 0.06 // of the allowed width, each side
export const MIN_TEXT_SIZE = 16

/** The text size (px at 1080 lines) that keeps `text` inside `maxWidth` output px. */
export function fitTextSize(text, size, frame, maxWidth) {
  const longest = Math.max(
    1,
    ...String(text ?? '')
      .split('\n')
      .map((l) => l.length),
  )
  const scale = Math.min(frame.width, frame.height) / 1080
  const room = maxWidth * (1 - 2 * SIDE_MARGIN)
  const width = longest * size * scale * AVERAGE_EM
  if (width <= room) return size
  return Math.max(MIN_TEXT_SIZE, Math.floor((size * room) / width))
}

/**
 * The width text may use: the band the picture is framed in, narrowed to the
 * strip a clip's crop leaves (a 9:16 crop inside a 16:9 band is 31% of it).
 */
export function textRoom(band, frame, cropRatio = null) {
  const strip = cropRatio ? Math.round(band.height * cropRatio) : Infinity
  return Math.min(frame.width, band.width, strip)
}
