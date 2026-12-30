// The part of the timeline a render covers: In to Out, in timeline seconds.
// Omitted In = the earliest start of anything (0 unless an overlay hangs before
// 0:00); omitted Out = the end of the timeline.
const r3 = (t) => Math.round(t * 1000) / 1000

/** Where In sits when the user has not set it: 0, or earlier if an overlay starts before 0:00. */
export function autoRenderIn(state) {
  let t = 0
  for (const c of state.clips ?? []) if ((c.track ?? 0) > 0) t = Math.min(t, c.assembledInTime ?? 0)
  for (const o of state.textOverlays ?? []) t = Math.min(t, o.inTime)
  for (const x of state.shapes ?? []) t = Math.min(t, x.inTime)
  for (const a of state.audioClips ?? []) t = Math.min(t, a.startTime)
  return r3(t)
}

/**
 * Move everything `d` seconds later (d >= 0), so a render that starts before 0:00
 * has the overhang after 0. The main track moves by the gap before its first clip.
 */
export function shiftState(state, d) {
  if (!(d > 0)) return state
  let first = true
  return {
    ...state,
    clips: (state.clips ?? []).map((c) => {
      if ((c.track ?? 0) === 0) {
        if (!first) return c
        first = false
        return { ...c, gapBefore: r3((c.gapBefore ?? 0) + d) }
      }
      const a = c.assembledInTime ?? 0
      const out = { ...c, assembledInTime: r3(a + d) }
      if (c.assembledOutTime != null) out.assembledOutTime = r3(c.assembledOutTime + d)
      return out
    }),
    textOverlays: (state.textOverlays ?? []).map((o) => ({
      ...o,
      inTime: r3(o.inTime + d),
      outTime: r3(o.outTime + d),
    })),
    shapes: (state.shapes ?? []).map((x) => ({ ...x, inTime: r3(x.inTime + d), outTime: r3(x.outTime + d) })),
    audioClips: (state.audioClips ?? []).map((a) => ({ ...a, startTime: r3(a.startTime + d) })),
  }
}

/**
 * The state to render and, given the frame rate, the melt `in=`/`out=` arguments.
 * Before 0:00 the timeline is shifted; after it melt trims the finished tractor.
 */
export function applyRenderRange(state) {
  const inT = Number.isFinite(state.renderIn) ? state.renderIn : autoRenderIn(state)
  const delta = inT < 0 ? -inT : 0
  return {
    state: shiftState(state, delta),
    meltArgs(fps) {
      const args = []
      const from = Math.max(inT, 0)
      if (from > 0) args.push(`in=${Math.round(from * fps)}`)
      if (Number.isFinite(state.renderOut))
        args.push(`out=${Math.max(0, Math.round((state.renderOut + delta) * fps) - 1)}`)
      return args
    },
  }
}
