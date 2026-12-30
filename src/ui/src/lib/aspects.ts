// The output's shape and the box the video sits in are two settings: the aspect
// ratio (the file) and the content container (the picture's box in it, always full
// width). They are stored together as one key: "9:16" when the container is the same
// as the aspect ratio, "4:3-in-9:16" when it is a shape of its own. The server reads
// the same keys (src/server/lib/aspects.js).
export const RATIOS: Record<string, number> = { '9:16': 9 / 16, '4:5': 4 / 5, '1:1': 1, '4:3': 4 / 3, '16:9': 16 / 9 }

/** The preview's frame per aspect ratio, in pixels at 1080 on the short side. */
const FRAMES: Record<string, { width: number; height: number }> = {
  '9:16': { width: 1080, height: 1920 },
  '4:5': { width: 1080, height: 1350 },
  '1:1': { width: 1080, height: 1080 },
  '4:3': { width: 1440, height: 1080 },
  '16:9': { width: 1920, height: 1080 },
}

/** A key's two settings. `container` is null when it is the same as the aspect ratio. */
export function splitAspect(key: string): { frame: string; container: string | null } {
  const [a, b] = key.split('-in-')
  return b ? { frame: b, container: a } : { frame: a, container: null }
}

/** The key for the two settings. A container that cannot fill the frame's width is dropped. */
export function joinAspect(frame: string, container: string | null): string {
  return container && containersFor(frame).includes(container) ? `${container}-in-${frame}` : frame
}

/** The containers a frame can hold at full width: every shape wider than it. */
export const containersFor = (frame: string): string[] => Object.keys(RATIOS).filter((r) => RATIOS[r] > RATIOS[frame])

const keys = Object.keys(RATIOS).flatMap((f) => [f, ...containersFor(f).map((c) => joinAspect(f, c))])

/** The container's width over height, for every key. */
export const ASPECT_RATIO: Record<string, number> = Object.fromEntries(keys.map((k) => [k, RATIOS[k.split('-in-')[0]]]))

/** The output frame for every key. */
export const FRAME_FOR_ASPECT: Record<string, { width: number; height: number }> = Object.fromEntries(
  keys.map((k) => [k, FRAMES[splitAspect(k).frame]]),
)
