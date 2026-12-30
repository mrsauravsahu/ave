// Text must stay inside the aspect ratio the video was asked for. The render
// shrinks an overlay until its longest line fits (src/server/lib/text-fit.js, the
// same function); the preview does it here so what you see is what renders.

export const AVERAGE_EM = 0.6
export const SIDE_MARGIN = 0.06
export const MIN_TEXT_SIZE = 16

export function fitTextSize(
  text: string,
  size: number,
  frame: { width: number; height: number },
  maxWidth: number,
): number {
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

export function textRoom(
  band: { width: number; height: number },
  frame: { width: number },
  cropRatio: number | null = null,
): number {
  const strip = cropRatio ? Math.round(band.height * cropRatio) : Infinity
  return Math.min(frame.width, band.width, strip)
}
