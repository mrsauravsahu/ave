/**
 * Cuts and captions from whisper's word timings.
 *
 * A project's `<source>.subtitle.srt` holds one word per entry (the ingest
 * writes it from the transcript's word timings). Everything here works on that
 * word list, so a cut lands between two words instead of inside one, and a
 * caption reads as a phrase instead of flashing word by word.
 *
 * - planCuts: a rough range in, clean clips out: snapped to whole sentences,
 *   with filler words and profanity cut out of the middle.
 * - composeCuts: build a sentence from picked phrases, in the order picked.
 * - groupCaptions: word entries on the assembled timeline -> phrase lines.
 */

/** Spoken filler, cut by default. Single words only: "like" is a real word too often. */
export const FILLERS = new Set(['uh', 'uhh', 'um', 'umm', 'uhm', 'erm', 'er', 'ah', 'ahh', 'hmm', 'mm', 'mhm'])

/** Cut by default. English plus the Hindi slang that turns up in Bengaluru traffic. */
export const PROFANITY = new Set([
  'shit',
  'shitty',
  'bullshit',
  'fuck',
  'fucking',
  'fucked',
  'fucker',
  'motherfucker',
  'damn',
  'dammit',
  'goddamn',
  'bitch',
  'bastard',
  'asshole',
  'ass',
  'crap',
  'dick',
  'piss',
  'pissed',
  'wtf',
  'bc',
  'mc',
  'bkl',
  'chutiya',
  'chutiye',
  'madarchod',
  'behenchod',
  'bhenchod',
  'saala',
  'saale',
  'gaand',
  'bsdk',
])

/** Cut whole, so dropping the swear word does not leave "holy" or "what the" behind. */
export const PROFANE_PHRASES = [
  'holy shit',
  'holy fuck',
  'what the fuck',
  'what the hell',
  'oh shit',
  'oh fuck',
  'oh my fucking god',
]

/** Lower case with the punctuation stripped, for matching. */
export const norm = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}']+/gu, '')
    .replace(/^'+|'+$/g, '')

const endsSentence = (text) => /[.?!…]["'”’)\]]*$/.test(String(text).trim())

/**
 * SRT entries -> words. An entry is normally one word; a multi-word entry (an
 * older segment-level file) is spread evenly over its time.
 * @returns [{ i, start, end, text }]
 */
export function wordsFromEntries(entries) {
  const words = []
  for (const e of entries) {
    const parts = String(e.text).split(/\s+/).filter(Boolean)
    const step = (e.end - e.start) / Math.max(1, parts.length)
    parts.forEach((text, k) => words.push({ start: e.start + k * step, end: e.start + (k + 1) * step, text }))
  }
  words.sort((a, b) => a.start - b.start)
  return words.map((w, i) => ({ ...w, i }))
}

/** Why a word is dropped, or null when it stays. */
export function dropReason(word, { dropFillers = true, dropProfanity = true, dropWords = [] } = {}) {
  const n = norm(word.text)
  if (!n) return null
  if (dropFillers && FILLERS.has(n)) return 'filler'
  if (dropProfanity && PROFANITY.has(n)) return 'profanity'
  if (dropWords.map(norm).includes(n)) return 'word'
  return null
}

/**
 * Words grouped into sentences: a sentence ends on . ? ! or at a pause longer
 * than `gap` seconds (whisper often leaves the full stop off).
 * @returns [{ from, to, start, end, text }] with word indexes from..to inclusive
 */
export function sentencesOf(words, { gap = 0.8 } = {}) {
  const out = []
  let from = 0
  for (let k = 0; k < words.length; k++) {
    const next = words[k + 1]
    if (!next || endsSentence(words[k].text) || next.start - words[k].end > gap) {
      const ws = words.slice(from, k + 1)
      out.push({ from, to: k, start: ws[0].start, end: ws.at(-1).end, text: ws.map((w) => w.text).join(' ') })
      from = k + 1
    }
  }
  return out
}

/**
 * Kept words -> clip ranges. Words that follow each other in the source with a
 * pause no longer than `maxGap` share one clip; a dropped word or a longer pause
 * starts a new one, so the dead air and the cut word are both gone. Each clip
 * gets `pad` seconds of breath before it and `tailPad` after, never reaching into a neighbouring
 * word that is not in the clip.
 *
 * `head` / `tail` stretch the first clip's start and the last clip's end: on a
 * ride the thing happens first and the rider reacts after, so the footage
 * before the first word is often the point. They stop at a neighbouring word
 * too, so no half-word plays.
 */
function runsToClips(words, keep, { maxGap = 0.45, pad = 0.12, tailPad = 0.25, head = 0, tail = 0 } = {}) {
  const clips = []
  const order = [...keep].sort((a, b) => a - b)
  let run = null
  const close = () => {
    if (!run) return
    const first = words[run.from]
    const last = words[run.to]
    const before = words[run.from - 1]
    const after = words[run.to + 1]
    const lead = run.from === order[0] ? Math.max(pad, head) : pad
    // Whisper's word ends run early, so the tail of a clip gets more breath
    // than its start: the last word is not clipped.
    const trail = run.to === order.at(-1) ? Math.max(tailPad, tail) : Math.max(pad, tailPad)
    const inTime = Math.max(first.start - lead, before ? before.end : 0, 0)
    const outTime = after ? Math.min(last.end + trail, after.start) : last.end + trail
    clips.push({
      // Whole ms, rounded inwards, so a cut never reaches into its neighbour.
      inTime: Math.ceil(inTime * 1000 - 1e-6) / 1000,
      outTime: Math.floor(Math.max(outTime, inTime + 0.05) * 1000 + 1e-6) / 1000,
      text: words
        .slice(run.from, run.to + 1)
        .filter((w) => keep.has(w.i))
        .map((w) => w.text)
        .join(' '),
    })
    run = null
  }
  for (const i of order) {
    if (run && i === run.to + 1 && words[i].start - words[run.to].end <= maxGap) run.to = i
    else {
      close()
      run = { from: i, to: i }
    }
  }
  close()
  return clips
}

/**
 * A rough range of a source -> clean clips.
 *
 * @param words   wordsFromEntries(...) for the source
 * @param opts.inTime/outTime  the range wanted, in source seconds
 * @param opts.snap  "sentence" (default) widens the range to the whole
 *                   sentences it touches; "word" keeps only the words inside it
 * @param opts.dropFillers/dropProfanity/dropWords  what to cut from the middle
 * @param opts.lead/tail  extra seconds of footage before the first word / after
 *                   the last. A rough inTime before the first word (or outTime
 *                   after the last) counts as lead (tail) by itself, so the
 *                   action before a reaction stays in.
 * @param opts.maxGap  longest pause kept inside a clip; raise it (2-3 s) when
 *                   the action happens between two sentences
 * @returns { clips: [{ inTime, outTime, text }], dropped: [{ text, start, reason }] }
 */
export function planCuts(words, opts = {}) {
  const { inTime = 0, outTime = Infinity, snap = 'sentence' } = opts
  let from = words.findIndex((w) => w.end > inTime)
  let to = words.findLastIndex((w) => w.start < outTime)
  if (from < 0 || to < from) return { clips: [], dropped: [] }
  if (snap === 'sentence') {
    const sentences = sentencesOf(words, opts)
    from = sentences.find((s) => s.to >= from).from
    to = sentences.find((s) => s.to >= to).to
  }
  const head = Math.max(opts.lead ?? 0, words[from].start - inTime)
  const tail = Number.isFinite(outTime) ? Math.max(opts.tail ?? 0, outTime - words[to].end) : (opts.tail ?? 0)
  return keepRange(words, from, to, { ...opts, head, tail })
}

/** Word indexes inside a profane phrase, so the whole phrase goes with the swear word. */
function profanePhraseWords(words, from, to) {
  const hit = new Set()
  for (const phrase of PROFANE_PHRASES) {
    const n = phrase.split(' ').length
    for (let i = findPhrase(words, phrase, from); i >= 0 && i + n - 1 <= to; i = findPhrase(words, phrase, i + 1)) {
      for (let k = i; k < i + n; k++) hit.add(k)
    }
  }
  return hit
}

function keepRange(words, from, to, opts, keep = new Set(), dropped = []) {
  const phrased = opts.dropProfanity === false ? new Set() : profanePhraseWords(words, from, to)
  for (let i = from; i <= to; i++) {
    const reason = phrased.has(i) ? 'profanity' : dropReason(words[i], opts)
    if (reason) dropped.push({ text: words[i].text, start: words[i].start, reason })
    else keep.add(i)
  }
  return { clips: runsToClips(words, keep, opts), dropped }
}

/** Index of the first word of `phrase` at or after word `after`, or -1. */
export function findPhrase(words, phrase, after = 0) {
  const want = String(phrase).split(/\s+/).map(norm).filter(Boolean)
  if (!want.length) return -1
  for (let i = after; i + want.length <= words.length; i++) {
    if (want.every((w, k) => norm(words[i + k].text) === w)) return i
  }
  return -1
}

/**
 * Build a sentence from picked phrases of one source, played in the order
 * picked: [{ say: "that is so close" }, { say: "everybody remembers the rules" }]
 * or word indexes [{ from: 12, to: 18 }]. A `say` is matched word for word,
 * punctuation and case ignored. Fillers and profanity inside a pick are still
 * cut unless the options turn that off.
 *
 * @returns { clips, dropped, missing: [say...] }
 */
export function composeCuts(words, picks, opts = {}) {
  const clips = []
  const dropped = []
  const missing = []
  for (const pick of picks) {
    let from = pick.from
    let to = pick.to
    if (pick.say != null) {
      from = findPhrase(words, pick.say, pick.after ?? 0)
      if (from < 0) {
        missing.push(pick.say)
        continue
      }
      to =
        from +
        String(pick.say)
          .split(/\s+/)
          .filter((w) => norm(w)).length -
        1
    }
    if (!(from >= 0 && to >= from && to < words.length)) {
      missing.push(pick.say ?? `${pick.from}-${pick.to}`)
      continue
    }
    const r = keepRange(words, from, to, { ...opts, head: pick.lead ?? 0, tail: pick.tail ?? 0 })
    clips.push(...r.clips)
    dropped.push(...r.dropped)
  }
  return { clips, dropped, missing }
}

/**
 * Word-per-entry captions on the assembled timeline -> phrase lines. A line
 * ends at a sentence end, at a cut (entries carry their `clip`), at a pause longer than `maxGap`, or before it would
 * pass `maxChars` (about two short lines at reel size) or `maxDur` seconds.
 * A line is held until the next one starts when the gap is short, so captions
 * do not blink between phrases.
 */
export function groupCaptions(entries, { maxChars = 32, maxGap = 0.6, maxDur = 3.2 } = {}) {
  const lines = []
  let cur = null
  for (const e of [...entries].sort((a, b) => a.start - b.start)) {
    const text = String(e.text).trim()
    if (!text) continue
    const fits =
      cur &&
      e.clip === cur.clip &&
      e.start - cur.end <= maxGap &&
      !endsSentence(cur.text) &&
      cur.text.length + 1 + text.length <= maxChars &&
      e.end - cur.start <= maxDur
    if (fits) {
      cur.text += ` ${text}`
      cur.end = e.end
    } else {
      if (cur) lines.push(cur)
      cur = { start: e.start, end: e.end, text, clip: e.clip }
    }
  }
  if (cur) lines.push(cur)
  for (let k = 0; k + 1 < lines.length; k++) {
    if (lines[k + 1].start - lines[k].end <= maxGap) lines[k].end = lines[k + 1].start
    // A word whisper gave no length still needs a moment on screen.
    lines[k].end = Math.min(Math.max(lines[k].end, lines[k].start + 0.3), lines[k + 1].start)
  }
  return lines.map(({ clip, ...line }) => line)
}
