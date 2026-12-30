// A clip's inTime/outTime are seconds of its source; `speed` says how fast they
// play, so on the timeline the clip is (outTime - inTime) / speed long. The
// editor reads it the same way (src/ui/src/lib/clip-speed.ts).

export const SPEED_MIN = 0.25;
export const SPEED_MAX = 4;

/** How fast a clip plays: 2 is twice as fast. Omitted or invalid = 1. */
export function speedOf(clip) {
  const s = Number(clip?.speed);
  return Number.isFinite(s) && s > 0 ? Math.max(SPEED_MIN, Math.min(SPEED_MAX, s)) : 1;
}

/** Seconds a clip takes on the timeline. */
export const clipLen = (clip) => (clip.outTime - clip.inTime) / speedOf(clip);

/** ffmpeg's atempo goes no lower than 0.5 a pass, so slower speeds take two. Pitch is kept. */
export function atempoChain(speed) {
  const steps = [];
  let left = speed;
  while (left < 0.5) { steps.push(0.5); left /= 0.5; }
  steps.push(left);
  return steps.map((s) => `atempo=${Number(s.toFixed(6))}`).join(",");
}
