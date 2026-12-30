// Reels from one long clip: the pure part. Which moments, in what order, cut
// where, and the saved-edit state that comes out. No I/O here, so it is tested
// directly (reels.test.js); reel-jobs.js does the files and processes, and the
// genai CLI's --reels mode (src/genai-editor/reels.js) asks the model.

export const REEL_SECONDS_DEFAULT = 30
export const REEL_SECONDS_MIN = 10
export const REEL_SECONDS_MAX = 90
// A ceiling on how many reels one run asks the model for, not a budget: a reel is
// a saved edit and its excerpts (no render), and the model is told to make fewer
// when the clip has fewer units worth a reel.
export const REEL_COUNT_MAX = 50

// How long a reel runs. A preset is a range: a reel may run past its target,
// up to the top of the range, so a spoken thought can finish. "precise" is the
// old exact-seconds control; even then speech is left out rather than cut.
export const REEL_LENGTHS = {
  short: { min: 15, target: 22, max: 30, label: 'Short (15-30 s)' },
  medium: { min: 30, target: 45, max: 60, label: 'Medium (30-60 s)' },
}
export const REEL_LENGTH_DEFAULT = 'short'

/** The asked-for length as {mode, min, target, max}. */
export function reelLength({ length, seconds } = {}) {
  if (length === 'precise') {
    const s = reelSeconds(seconds)
    return { mode: 'precise', min: s, target: s, max: s }
  }
  const mode = REEL_LENGTHS[length] ? length : REEL_LENGTH_DEFAULT
  const { min, target, max } = REEL_LENGTHS[mode]
  return { mode, min, target, max }
}

// A cut-heavy reel: an action moment is a few seconds of something happening.
// A spoken one is a whole thought (stages/highlights.py) and is never trimmed:
// a reel that cannot fit it leaves it out instead of cutting the sentence.
const ACTION_MIN = 1.5
const ACTION_MAX = 4
// Two moments in one reel at least this far apart, so a reel is not three
// angles of the same junction.
const SPREAD = 20

const round = (t) => Math.round(t * 1000) / 1000
const lenOf = (c) => c.end - c.start

/** Clamp the asked-for reel length, falling back to the default. */
export function reelSeconds(v) {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return REEL_SECONDS_DEFAULT
  return Math.min(REEL_SECONDS_MAX, Math.max(REEL_SECONDS_MIN, Math.round(n)))
}

export function reelCount(v) {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n >= 1 ? Math.min(REEL_COUNT_MAX, n) : 1
}

/** The length a moment is used at: actions trimmed to a beat of action, speech whole. */
export function usedLength(c) {
  return c.kind === 'speech' ? lenOf(c) : Math.min(lenOf(c), ACTION_MAX)
}

/**
 * The ids with their spoken moments put in the order they were said, each in
 * one of the slots speech already had: the model may interleave action and
 * speech as it likes, but a reply never plays before what it answers.
 */
export function speechInOrder(ids, candidates) {
  const byId = new Map(candidates.map((c) => [c.id, c]))
  const spoken = ids
    .filter((id) => byId.get(id)?.kind === 'speech')
    .sort((a, b) => byId.get(a).start - byId.get(b).start)
  let k = 0
  return ids.map((id) => (byId.get(id)?.kind === 'speech' ? spoken[k++] : id))
}

/**
 * Pick moments for `count` reels without a model: best score first, spread out,
 * no moment in two reels. Each reel is chronological, because a ride told in
 * order reads as a ride. Talking clips lean on speech, rides on action; a mixed
 * clip gets both, best first.
 */
export function pickMoments(
  candidates,
  { count = 1, seconds = REEL_SECONDS_DEFAULT, max = seconds + 2, type = 'mixed', exclude = [] } = {},
) {
  const taken = new Set(exclude)
  const weight = (c) =>
    c.score +
    (type === 'talking' && c.kind === 'speech' ? 0.5 : 0) +
    (type === 'ride' && c.kind === 'action' ? 0.15 : 0)
  const pool = candidates
    .filter((c) => lenOf(c) >= ACTION_MIN * 0.66 && !taken.has(c.id))
    .sort((a, b) => weight(b) - weight(a))
  const reels = []
  for (let r = 0; r < count; r++) {
    const chosen = []
    let total = 0
    for (const c of pool) {
      if (taken.has(c.id)) continue
      if (chosen.some((o) => Math.abs(o.start - c.start) < SPREAD)) continue
      const len = usedLength(c)
      // Never past the top of the length range (a thought too long for it is
      // left for a longer reel, not cut).
      if (total + len > max) continue
      chosen.push(c)
      taken.add(c.id)
      total += len
      if (total >= seconds - 1) break
    }
    // Nothing fits the range (every moment is a longer thought): the shortest
    // one alone, whole, rather than no reel.
    if (!chosen.length) {
      const c = pool.filter((x) => !taken.has(x.id)).sort((a, b) => usedLength(a) - usedLength(b))[0]
      if (!c) break
      chosen.push(c)
      taken.add(c.id)
    }
    reels.push(chosen.sort((a, b) => a.start - b.start).map((c) => c.id))
  }
  return reels
}

/**
 * Move a cut point onto the biggest visual change within `reach` seconds, so
 * the cut lands on action. `motion` is the per-second scene score from
 * highlights.json; with none, the time is left as it is.
 */
export function snapToAction(t, motion, { reach = 1, min = 0, max = Infinity } = {}) {
  if (!Array.isArray(motion) || !motion.length) return t
  let best = null
  for (let s = Math.ceil(t - reach); s <= Math.floor(t + reach); s++) {
    if (s < min || s > max || s < 0 || s >= motion.length) continue
    if (best == null || motion[s] > motion[best]) best = s
  }
  // A still stretch has nothing to cut on; keep the planned time.
  return best != null && motion[best] > 0.05 ? best : t
}

/**
 * Candidate ids -> editor clips over one source: filled to `seconds` (the
 * target), never past `max`. Action moments are trimmed around their middle
 * and their ends snapped to action, and the last one may be shortened to fit.
 * Spoken moments are whole thoughts and are never trimmed: one that does not
 * fit is skipped (only a reel's first clip may run past `max`, so a reel is
 * never empty), and they play in the order they were said. A reel that runs
 * short stays short rather than padding with dead road.
 */
export function fitReel(
  ids,
  candidates,
  { source, seconds = REEL_SECONDS_DEFAULT, max = seconds, motion = null, duration = Infinity } = {},
) {
  const byId = new Map(candidates.map((c) => [c.id, c]))
  const clips = []
  let total = 0
  for (const id of speechInOrder(ids, candidates)) {
    if (total >= seconds - 0.5 && clips.length) break
    const c = byId.get(id)
    if (!c) continue
    let inTime = c.start
    let outTime = c.end
    if (c.kind !== 'speech' && outTime - inTime > ACTION_MAX) {
      const mid = (inTime + outTime) / 2
      inTime = snapToAction(mid - ACTION_MAX / 2, motion, { reach: 0.5, min: c.start, max: c.end })
      outTime = Math.min(c.end, inTime + ACTION_MAX)
    }
    inTime = Math.max(0, inTime)
    outTime = Math.min(duration, outTime)
    const room = max - total
    if (outTime - inTime > room && clips.length) {
      if (c.kind === 'speech') continue
      if (room < 1) continue
      outTime = inTime + room
    }
    if (outTime - inTime < 0.5) continue
    clips.push({
      id: `clip-${clips.length}`,
      source,
      inTime: round(inTime),
      outTime: round(outTime),
      moment: c.id,
      kind: c.kind,
    })
    total += outTime - inTime
  }
  return { clips, seconds: round(total) }
}

const SUBTITLE_POS = { top: 67, margin: 0, size: 96, halign: 'centre' }

// --- text style -------------------------------------------------------------

/**
 * How a reel's title and subtitles look: font, size (pixels at 1080 lines) and
 * shadow for each. Built-in defaults, then the account's own (Settings >
 * Accounts), then what was asked for this run; a font left null is the
 * renderer's default. A shadow is {enabled, dx, dy, opacity, color}.
 */
/**
 * The frame a reel of this footage is made in: the whole picture contained in
 * a vertical 9:16 file (black above and below), so nothing of a landscape ride
 * is cropped away. Footage that is already upright fills 9:16 as it is.
 * `rotation` is the file's display rotation, which swaps width and height.
 */
export function reelAspectFor(width, height, rotation = 0) {
  let [w, h] = [Number(width), Number(height)]
  if (!(w > 0 && h > 0)) return '16:9-in-9:16'
  if (Math.abs(Number(rotation) || 0) % 180 === 90) [w, h] = [h, w]
  const ratio = w / h
  if (ratio >= 1.55) return '16:9-in-9:16'
  if (ratio >= 1.15) return '4:3-in-9:16'
  return '9:16'
}

export const REEL_STYLE_DEFAULT = {
  titleFont: null,
  titleSize: 72,
  titleShadow: null,
  subtitleFont: null,
  subtitleSize: 96,
  subtitleShadow: null,
  // What every reel had before these were settable: a black outline (3 px on
  // the title, 2 px on subtitles) and a black box at 35% behind both.
  titleOutline: 3,
  titleBox: { enabled: true, color: '000000', opacity: 0.35 },
  subtitleOutline: 2,
  subtitleBox: { enabled: true, color: '000000', opacity: 0.35 },
}

/** Outline width in px at 1080 lines; 0 = none. */
const OUTLINE_MAX = 12
const SIZE_MIN = 24
const SIZE_MAX = 240

/** A box behind the text: { enabled, color, opacity }, or null for none. */
function cleanBox(raw) {
  if (!raw || raw.enabled === false) return null
  const o = Number(raw.opacity)
  return {
    enabled: true,
    color:
      typeof raw.color === 'string' && /^#?[0-9a-f]{6}$/i.test(raw.color)
        ? raw.color.replace('#', '').toLowerCase()
        : '000000',
    opacity: Number.isFinite(o) ? Math.min(1, Math.max(0, o)) : 0.35,
  }
}

function cleanShadow(raw) {
  if (!raw || raw.enabled === false) return null
  const n = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d)
  return {
    enabled: true,
    dx: n(raw.dx, -24, 24, -4),
    dy: n(raw.dy, -24, 24, 4),
    opacity: n(raw.opacity, 0, 1, 0.55),
    color:
      typeof raw.color === 'string' && /^#?[0-9a-f]{6}$/i.test(raw.color)
        ? raw.color.replace('#', '').toLowerCase()
        : '000000',
  }
}

/**
 * Only the fields that were set, cleaned: `undefined` means "not said" (fall
 * through), null font / shadow `{enabled:false}` means "say none".
 */
export function normaliseReelStyle(raw = {}) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  for (const k of ['titleFont', 'subtitleFont']) {
    if (raw[k] === null || raw[k] === '') out[k] = null
    else if (typeof raw[k] === 'string') out[k] = raw[k].trim().slice(0, 100)
  }
  for (const k of ['titleSize', 'subtitleSize']) {
    const v = Number(raw[k])
    if (raw[k] != null && Number.isFinite(v)) out[k] = Math.round(Math.min(SIZE_MAX, Math.max(SIZE_MIN, v)))
  }
  for (const k of ['titleShadow', 'subtitleShadow']) {
    if (raw[k] !== undefined) out[k] = cleanShadow(raw[k])
  }
  for (const k of ['titleOutline', 'subtitleOutline']) {
    const v = raw[k] === null ? 0 : Number(raw[k])
    if (raw[k] !== undefined && raw[k] !== '' && Number.isFinite(v))
      out[k] = Math.round(Math.min(OUTLINE_MAX, Math.max(0, v)) * 2) / 2
  }
  for (const k of ['titleBox', 'subtitleBox']) {
    if (raw[k] !== undefined) out[k] = cleanBox(raw[k])
  }
  return out
}

/** Defaults <- the account's style <- this run's. A run's `font` sets both fonts. */
export function resolveReelStyle(accountStyle = {}, run = {}) {
  const r = { ...run }
  if (r.font !== undefined) {
    r.titleFont ??= r.font
    r.subtitleFont ??= r.font
  }
  return { ...REEL_STYLE_DEFAULT, ...normaliseReelStyle(accountStyle), ...normaliseReelStyle(r) }
}

/**
 * A reel's edit state with `style` (resolveReelStyle's) on its title and
 * subtitles, the cuts untouched: re-rendering a reel in a new look without
 * picking or cutting again. Pure; returns a new state.
 */
/** The title overlay's outline and box, in the editor's own overlay fields. */
function titleLook(st) {
  const box = st.titleBox
  return {
    outline: st.titleOutline,
    background: box ? `#${box.color}` : null,
    ...(box ? { backgroundOpacity: box.opacity } : {}),
  }
}

/** The subtitles' outline and box, in the edit's own keys. */
function subtitleLook(st) {
  const box = st.subtitleBox
  return {
    subtitleOutline: st.subtitleOutline,
    subtitleBackground: box ? { ...box, enabled: true } : { enabled: false, color: '000000', opacity: 0.35 },
  }
}

export function applyReelStyle(state, style = REEL_STYLE_DEFAULT) {
  const st = { ...REEL_STYLE_DEFAULT, ...style }
  const next = { ...state }
  next.textOverlays = (state.textOverlays ?? []).map((o) => {
    if (o.id !== 'text-0') return o
    const { font, shadow, outline, background, backgroundOpacity, ...rest } = o
    return {
      ...rest,
      pos: { ...(o.pos ?? { top: 22, margin: 0, halign: 'centre' }), size: st.titleSize },
      ...(st.titleFont ? { font: st.titleFont } : {}),
      ...(st.titleShadow ? { shadow: st.titleShadow } : {}),
      ...titleLook(st),
    }
  })
  next.subtitlePos = { ...SUBTITLE_POS, ...(state.subtitlePos ?? {}), size: st.subtitleSize }
  delete next.subtitleShadow
  if (st.subtitleShadow) next.subtitleShadow = st.subtitleShadow
  Object.assign(next, subtitleLook(st))
  // The subtitles' font is the edit's default font; the title names its own.
  delete next.defaultFont
  if (st.subtitleFont) next.defaultFont = st.subtitleFont
  return next
}

/**
 * The saved-edit state for one reel. Subtitles are on only when a spoken moment
 * made it in: a ride reel of engine and wind has nothing to caption, and an
 * empty caption track would only show a stray hallucinated word.
 */
export function reelEditState({
  clips,
  name,
  title = '',
  prompt,
  planner,
  reason = null,
  clipType = null,
  seconds,
  job = null,
  clip = null,
  described = null,
  style = REEL_STYLE_DEFAULT,
}) {
  const st = { ...REEL_STYLE_DEFAULT, ...style }
  const total = clips.reduce((t, c) => t + (c.outTime - c.inTime), 0)
  const hasSpeech = clips.some((c) => c.kind === 'speech')
  const first = clips[0] ? clips[0].outTime - clips[0].inTime : 0
  const textOverlays = title
    ? [
        {
          id: 'text-0',
          text: String(title).slice(0, 60),
          inTime: 0,
          outTime: round(Math.min(first, 2.5)),
          pos: { top: 22, margin: 0, size: st.titleSize, halign: 'centre' },
          ...(st.titleFont ? { font: st.titleFont } : {}),
          ...(st.titleShadow ? { shadow: st.titleShadow } : {}),
          ...titleLook(st),
        },
      ]
    : []
  return {
    // The editor ignores unknown clip keys, but the moment ids are worth keeping:
    // they say which index entry each cut came from.
    clips: clips.map(({ kind, ...c }) => c),
    textOverlays,
    audioClips: [],
    showSubtitles: hasSpeech,
    subtitlePos: { ...SUBTITLE_POS, size: st.subtitleSize },
    ...(st.subtitleShadow ? { subtitleShadow: st.subtitleShadow } : {}),
    ...subtitleLook(st),
    // The subtitles' font is the edit's default font; the title names its own.
    ...(st.subtitleFont ? { defaultFont: st.subtitleFont } : {}),
    selectedLut: null,
    name: String(name || 'Reel').slice(0, 60),
    prompt,
    // `job` and `clip` let a regenerate replace exactly these reels; `described`
    // says whether the account's description was there to pick by.
    reel: {
      job,
      clip,
      described,
      targetSeconds: seconds,
      seconds: round(total),
      planner,
      reason,
      clipType,
      moments: clips.map((c) => c.moment),
    },
  }
}

// --- whose clip is it -------------------------------------------------------

/**
 * Which account a clip's reels are for, as far as fixed rules can tell.
 * Footage is global, so: the clip's own `account` (source.json) when something
 * set it, else the account pinned in Settings, else the only account there is.
 * With several accounts and nothing chosen, the genai service looks at the
 * footage and picks (`pick` lists who it chooses from). `accounts` is
 * [{account, description}].
 */
export function clipAccountRule({ sourceAccount = null, pinned = null, accounts = [] } = {}) {
  if (sourceAccount) return { account: sourceAccount, how: 'set on the clip' }
  if (pinned) return { account: pinned, how: 'pinned in Settings' }
  const names = accounts.map((a) => a.account)
  if (names.length === 1) return { account: names[0], how: 'the only account' }
  if (!names.length) return { account: null, how: 'no accounts yet' }
  return { pick: names }
}

/**
 * The account to use when the model could not pick: the only described one
 * among `pick`, else none (the job then says to choose one).
 */
export function fallbackAccount(pick, accounts) {
  const described = accounts.filter((a) => pick.includes(a.account) && (a.description ?? '').trim())
  return described.length === 1 ? described[0].account : null
}
