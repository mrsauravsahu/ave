import { speedOf } from './clip-speed.js'

// An overlay can sit partly before 0:00 in the editor; the saved edit keeps its
// full length. The render sees only what is after 0:00, so this cuts the
// overhang off a copy of the state, never the saved edit.
const r3 = (t) => Math.round(t * 1000) / 1000

export function clipPreZero(state) {
  // An item that ends at or before 0:00 is wholly in the overhang: nothing of it is rendered.
  return {
    ...state,
    clips: (state.clips ?? [])
      .filter((c) => (c.track ?? 0) === 0 || (c.assembledOutTime ?? Infinity) > 0)
      .map((c) => {
        const a = c.assembledInTime ?? 0
        if ((c.track ?? 0) === 0 || a >= 0) return c
        return { ...c, inTime: r3(c.inTime - a * speedOf(c)), assembledInTime: 0 }
      }),
    textOverlays: (state.textOverlays ?? [])
      .filter((o) => o.outTime > 0)
      .map((o) => (o.inTime < 0 ? { ...o, inTime: 0 } : o)),
    shapes: (state.shapes ?? []).filter((x) => x.outTime > 0).map((x) => (x.inTime < 0 ? { ...x, inTime: 0 } : x)),
    audioClips: (state.audioClips ?? [])
      .filter((a) => a.startTime + a.duration > 0)
      .map((a) =>
        a.startTime < 0 ? { ...a, startTime: 0, duration: r3(a.duration + a.startTime), skip: r3(-a.startTime) } : a,
      ),
  }
}
