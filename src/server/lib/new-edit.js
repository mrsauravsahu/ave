// Starting a new edit: the working timeline (the draft in ave.json) is emptied, or
// starts with the project's one video. What is on the draft and in no saved edit is
// reported first, so it can be saved.

/** What a new edit clears. Fonts and the subtitles' look stay: they are the project's. */
const CONTENT_KEYS = [
  'clips',
  'textOverlays',
  'shapes',
  'audioClips',
  'hiddenTracks',
  'layerNames',
  'layerGrades',
  'renderIn',
  'renderOut',
]
const DROPPED_KEYS = [...CONTENT_KEYS, 'showSubtitles', 'videoVolume', 'selectedLut']

const FREEZE_RE = /^freeze-.*\.mp4$/i

/** The project's own footage: not the stills and memes the editor puts beside it. */
export const footageOf = (videos, extras = []) => videos.filter((f) => !FREEZE_RE.test(f) && !extras.includes(f))

/** Same text for the same value, whatever order its keys were written in. */
const stable = (v) =>
  Array.isArray(v)
    ? `[${v.map(stable).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v)
          .filter((k) => v[k] !== undefined && v[k] !== null)
          .sort()
          .map((k) => `${k}:${stable(v[k])}`)
          .join(',')}}`
      : JSON.stringify(v ?? null)

function contentOf(state) {
  const out = { subtitles: state?.showSubtitles !== false }
  for (const key of CONTENT_KEYS) {
    const v = state?.[key]
    if (v == null || (typeof v === 'object' && !Object.keys(v).length)) continue
    out[key] = v
  }
  return stable(out)
}

/** The draft nobody has touched: every clip a whole video as the server laid it out. */
const isSeed = (draft) =>
  !['textOverlays', 'shapes', 'audioClips'].some((k) => draft[k]?.length) &&
  !Object.keys(draft.layerGrades ?? {}).length &&
  (draft.clips ?? []).every(
    (c, i) => c.id === `clip-${i}` && c.inTime === 0 && !c.track && !c.gapBefore && !c.filters && !c.layout && !c.speed,
  ) &&
  new Set((draft.clips ?? []).map((c) => c.source)).size === (draft.clips ?? []).length

/** True when the draft holds work that is in no saved edit. */
export function draftUnsaved(draft, edits = [], durationOf = () => null) {
  if (!['clips', 'textOverlays', 'shapes', 'audioClips'].some((k) => draft[k]?.length)) return false
  if (isSeed(draft) && draft.clips.every((c) => Math.abs((durationOf(c.source) ?? NaN) - c.outTime) < 0.05))
    return false
  const now = contentOf(draft)
  return !edits.some((e) => contentOf(e.state) === now)
}

/** The draft a new edit starts from. */
export function freshDraft(draft, footage, durationOf) {
  const next = Object.fromEntries(Object.entries(draft).filter(([k]) => !DROPPED_KEYS.includes(k)))
  const only = footage.length === 1 ? { source: footage[0], outTime: durationOf(footage[0]) } : null
  next.clips = only?.outTime ? [{ id: 'clip-0', source: only.source, inTime: 0, outTime: only.outTime }] : []
  next.textOverlays = []
  next.audioClips = []
  return next
}
