// Ready-to-post reels from one long clip (backlog 7.11, 7.21, 7.22).
//
// The general planner reads whole transcripts and, with --vision, frames every
// 4 s up to 40 of them: on a 40 minute ride that is the first 160 seconds, and
// a run takes 6-10 minutes per edit. This mode storyboards instead. The server
// hands over the whole clip in .ave/reel-request.json: every subtitle, the
// moment index (stages/highlights.py) and the motion curve. Here:
//
//   lines     the subtitles grouped into phrases (L1..Ln)
//   passages  lines said without a long pause between them (P1..Pn): one
//             stretch of talk, the unit a story, a rant or an observation is in
//   vision    one batch of frames just before the biggest passages (what the
//             rider was reacting to, which often happened a moment earlier)
//             and one at the top action moments
//
// The model reads all of it in order and writes each reel as one unit: a
// passage, or the part of it that holds the point, with how far before the
// first word to start, and action only before or after the talk. The server
// keeps it honest: a passage plays as one continuous cut (never jumping over
// what was said in between), cuts land on whole sentences, and speech has
// priority over action for the length. Fitting to length, cutting on action
// and the saved-edit shape are src/server/lib/reels.js, shared with the no-model
// fallback, so a reel comes out either way.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { chat, progress } from './backend.js'
import { extractFrames } from './frames.js'
import { labelChunk } from './scenes.js'
import { phrases } from './sentences.js'
import { projectDir } from './projects.js'
import { saveEdit } from './ave.js'
import { accountPromptLines } from '../server/lib/accounts.js'
import { fitReel, pickMoments, reelEditState, usedLength } from '../server/lib/reels.js'

// One batch: the labeller's own batch size, so it is one vision request.
const VISION_FRAMES = 12
// Action moments the planner is shown: enough to cut between, few enough that
// the subtitles stay most of the prompt.
const SHOWN_ACTIONS = 36
// Subtitle lines past this are merged pairwise, so a long talking clip still
// fits one prompt whole rather than being cut off.
const LINES_MAX = 400
// Silence that ends a passage. A rider talks in bursts between looking at the
// road, so a few seconds is still the same thought.
const PASSAGE_GAP = 6
// A spoken cut opens a little before its first word and closes a little after
// its last, never into the neighbouring line.
const LEAD = 0.25
const TAIL = 0.4
// How far before the first word a reel may start, to show what was reacted to.
const LEAD_MAX = 8
// Where the "just before" frame is read, before a passage's first word.
const BEFORE = 3
// How far a cut may be widened to reach the start or end of a sentence.
const SENTENCE_REACH = 6
// A spoken span shorter than this is a fragment ("Hence,"): its whole passage
// is used instead when that fits.
const FRAGMENT = 3
// In a reel about something said, action is context: one hook before the talk
// and one shot after it, each from within this many seconds of it.
const NEAR = 90

// Inside a spoken cut, a silence longer than this is cut out: the rider looking
// at the road between two halves of a sentence. Shorter ones are speech rhythm.
const PAUSE_CUT = 0.6
// Kept around each piece of a tightened cut, so no word is clipped.
const PIECE_LEAD = 0.1
const PIECE_TAIL = 0.15
// Words that are not saying anything. "like" and "you know" are left alone:
// too often they are the sentence.
const FILLER = /^(u+[hm]+|e+r+m*|a+h+|h+m+|m+h*m+|mhm|uh-huh)$/

const REELS_SCHEMA = {
  type: 'object',
  properties: {
    reels: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['story', 'rant', 'observation', 'action'] },
          why: { type: 'string' },
          beats: { type: 'array', items: { type: 'string' } },
          lead: { type: 'number' },
          name: { type: 'string' },
          title: { type: 'string' },
        },
        required: ['kind', 'beats', 'name'],
      },
    },
  },
  required: ['reels'],
}

const SYSTEM = `You storyboard short vertical reels (9:16) from one long ride recorded on a
camera, the way an editor who watched the whole thing would.

You get the whole recording in order:
- passages of talk, "P3 [1639.1-1669.1] 30.0s", each with what the camera
  showed just before the rider started talking, then its subtitle lines
  ("L6 [1639.1-1644.1] ..."). A passage is one stretch of talk.
- between them, the strongest action moments ("m3 [318.0-323.0] action ..."):
  peaks of movement and sound, some with what the frame shows.

First read all of it and find the units worth a reel. Each reel is ONE unit:
- "story": something happens and the rider reacts or tells it (setup, event,
  reaction).
- "rant": an opinion built up over several lines (traffic, drivers, roads).
- "observation": the rider notices something and comments on it.
- "action": no talk worth using, just the best riding, for a clip or a part
  of it where nothing much is said.
Talk that is filler, half a word, or makes no sense alone is not a unit.

Then write each reel as beats, in play order:
- "P3" plays the whole passage; "L6-L14" plays just those lines of it, when
  the point is a part of a longer passage. Start where the thought starts and
  end where it finishes. Never pick lines with a gap of unused lines from the
  same passage between them: the cut would jump while the rider is talking.
- "m3" is an action moment, allowed only as a short hook before the talk or
  after the talk ends, never between lines of one passage. A rant or an
  observation needs no action at all; the road under the talk is the picture.
- Long pauses, "um"/"uh" and stumbles inside a spoken beat are cut out
  automatically, so choose by what is said, not by how cleanly it was said.
- "lead": seconds (0-${LEAD_MAX}) to start before the first spoken line. Riders
  often react a moment late: when the frame before a passage shows what they
  are reacting to (a vehicle cutting in, a view), lead in far enough to show it.

Rules:
- Only units that mean something to someone who sees nothing else of the
  ride; asked for more reels than there are, make fewer.
- One unit per reel, told from start to finish. Different reels use different
  units; no line or moment twice.
- Each reel adds up to the length asked for. When a range is given, a reel may
  run to the top of it so a thought can finish; length gives way before
  meaning, so never cut a thought short to fit.
- The first second decides whether anyone keeps watching: when the unit
  allows, open on what was reacted to (lead) or one strong action hook.
- When the account is described, that description decides which units to
  keep, the tone of the name and title, and what the reel is for.
- With no description, pick neutrally: the clearest stories and remarks,
  then the best riding.
"why" is one short sentence on what the reel is about. "name" is a short name
for the edit; "title" is optional on-screen text for the first two seconds,
at most 5 words, or "" for none.

Reply {"reels":[{"kind":"rant","why":"...","beats":["P3"],"lead":2,"name":"...","title":"..."}]}.`

const round = (t) => Math.round(t * 1000) / 1000
const endsSentence = (text) => /[.?!]["')\]]?$/.test(String(text).trim())
const overlaps = (x, y) => x.start < y.end && y.start < x.end

/**
 * The clip's subtitles as numbered storyboard lines, whole phrases rather than
 * the transcript's single words. Merged pairwise while there are too many.
 * Without subtitles (an older request), the index's spoken moments stand in.
 */
export function storyLines(request) {
  let list =
    Array.isArray(request.subtitles) && request.subtitles.length
      ? phrases(request.subtitles)
      : (request.candidates ?? [])
          .filter((c) => c.kind === 'speech' && c.text)
          .sort((a, b) => a.start - b.start)
          .map((c) => ({ start: c.start, end: c.end, text: c.text }))
  while (list.length > LINES_MAX) {
    const merged = []
    for (let i = 0; i < list.length; i += 2) {
      const [a, b] = [list[i], list[i + 1]]
      merged.push(b ? { start: a.start, end: b.end, text: `${a.text} ${b.text}` } : a)
    }
    list = merged
  }
  return list.map((l, i) => ({
    id: `L${i + 1}`,
    start: round(l.start),
    end: round(l.end),
    text: String(l.text).trim(),
  }))
}

/** Lines said without a pause longer than `gap` between them, as P1..Pn: { id, a, b, start, end }. */
export function passagesOf(lines, { gap = PASSAGE_GAP } = {}) {
  const out = []
  lines.forEach((l, k) => {
    const cur = out.at(-1)
    if (cur && l.start - lines[cur.b].end <= gap) {
      cur.b = k
      cur.end = l.end
    } else out.push({ id: `P${out.length + 1}`, a: k, b: k, start: l.start, end: l.end })
  })
  return out
}

/** "P3" | "L12-L15" | "L12" -> [first, last] line indexes, or null. */
function spanOf(beat, lines, passages) {
  const s = String(beat).trim()
  const p = /^P(\d+)$/i.exec(s)
  if (p) {
    const ps = passages[Number(p[1]) - 1]
    return ps ? [ps.a, ps.b] : null
  }
  const m = /^L(\d+)(?:\s*[-–]\s*L?(\d+))?$/i.exec(s)
  if (!m) return null
  let a = Number(m[1]) - 1
  let b = m[2] ? Number(m[2]) - 1 : a
  if (a > b) [a, b] = [b, a]
  if (a < 0 || b >= lines.length) return null
  return [a, b]
}

/**
 * A span widened to whole sentences and kept whole: back to where its sentence
 * starts and on to where it ends, within its passage and SENTENCE_REACH; a
 * fragment becomes its whole passage when that fits in `max`.
 */
export function wholeSpan([a, b], lines, passageOf, passages, { max = Infinity } = {}) {
  const pa = passages[passageOf[a]]
  const pb = passages[passageOf[b]]
  while (
    a > pa.a &&
    !endsSentence(lines[a - 1].text) &&
    lines[b].end - lines[a - 1].start <= max &&
    lines[a].start - lines[a - 1].start <= SENTENCE_REACH
  )
    a--
  const endAt = lines[b].end
  while (
    b < pb.b &&
    !endsSentence(lines[b].text) &&
    lines[b + 1].end - endAt <= SENTENCE_REACH &&
    lines[b + 1].end - lines[a].start <= max
  )
    b++
  // A fragment ("Hence,") is the end or start of a thought said around it:
  // the whole passage when it fits, else grown back (what led up to it), then
  // on, a line at a time, up to `max`.
  if (lines[b].end - lines[a].start < FRAGMENT && pa === pb) {
    if (pa.end - pa.start <= max) return [pa.a, pa.b]
    while (a > pa.a && lines[b].end - lines[a - 1].start <= max) a--
    while (b < pb.b && lines[b + 1].end - lines[a].start <= max) b++
  }
  return [a, b]
}

/** A spoken span as a moment fitReel can play: whole, padded, never into its neighbours. */
function spanMoment(a, b, lines, duration, lead = LEAD) {
  const before = a > 0 ? lines[a - 1].end + 0.1 : 0
  const after = b + 1 < lines.length ? lines[b + 1].start : duration
  const start = round(Math.max(0, before, lines[a].start - Math.max(LEAD, lead)))
  const end = round(Math.min(duration, after, lines[b].end + TAIL))
  return {
    id: a === b ? lines[a].id : `${lines[a].id}-${lines[b].id}`,
    kind: 'speech',
    start,
    end: Math.max(end, start + 0.5),
    score: 1,
    text: lines
      .slice(a, b + 1)
      .map((l) => l.text)
      .join(' '),
  }
}

function actionLine(c, tags) {
  const tag = tags.get(c.id)
  return `${c.id} [${c.start.toFixed(1)}-${c.end.toFixed(1)}] action, ${usedLength(c).toFixed(1)}s, score ${c.score}${tag ? `: ${tag}` : ''}`
}

/** Passages with their lines, and action moments, in one timeline as the model reads it. */
export function storyboard(lines, actions, tags = new Map(), passages = passagesOf(lines)) {
  const rows = []
  for (const p of passages) {
    const before = tags.get(p.id)
    rows.push({
      t: p.start,
      text: `${p.id} [${p.start.toFixed(1)}-${p.end.toFixed(1)}] ${(p.end - p.start).toFixed(1)}s of talk${before ? `; just before: ${before}` : ''}`,
    })
    for (let k = p.a; k <= p.b; k++) {
      const l = lines[k]
      rows.push({
        t: l.start + 1e-6 * (k + 1),
        text: `  ${l.id} [${l.start.toFixed(1)}-${l.end.toFixed(1)}] "${l.text}"`,
      })
    }
  }
  for (const c of actions) rows.push({ t: c.start, text: actionLine(c, tags) })
  return rows.sort((a, b) => a.t - b.t).map((r) => r.text)
}

/**
 * The model's reels, checked and made whole: real lines and moments; the
 * spans of one passage merged into one continuous cut (an action the model
 * put between them moves after it); spans widened to whole sentences; no line
 * in two reels; no action over talk. Speech has priority for the length: the
 * actions that would push the reel past `max` are dropped, last first.
 */
export function checkBeats(raw, { lines, actions, count, duration, max = Infinity, passages = passagesOf(lines) }) {
  const byId = new Map(actions.map((c) => [c.id, c]))
  const passageOf = []
  passages.forEach((p, i) => {
    for (let k = p.a; k <= p.b; k++) passageOf[k] = i
  })
  const usedLines = new Set()
  const spans = []
  const reels = []
  for (const r of Array.isArray(raw?.reels) ? raw.reels.slice(0, count) : []) {
    const beats = Array.isArray(r?.beats) ? r.beats : Array.isArray(r?.moments) ? r.moments : []
    // Each passage's spans, merged: first to last line the model used.
    const merged = new Map()
    const order = []
    for (const beat of beats) {
      const span = spanOf(beat, lines, passages)
      if (!span) {
        if (byId.has(String(beat))) order.push({ action: String(beat) })
        continue
      }
      const key = `${passageOf[span[0]]}-${passageOf[span[1]]}`
      const have = [...merged.entries()].find(
        ([, v]) =>
          !(span[1] < v[0] || span[0] > v[1]) ||
          passageOf[span[0]] === passageOf[v[0]] ||
          passageOf[span[1]] === passageOf[v[1]],
      )
      if (have) {
        have[1][0] = Math.min(have[1][0], span[0])
        have[1][1] = Math.max(have[1][1], span[1])
      } else {
        merged.set(key, [...span])
        order.push({ speech: key })
      }
    }
    const lead = Math.min(LEAD_MAX, Math.max(0, Number(r?.lead) || 0))
    const ids = []
    let firstSpoken = true
    for (const o of order) {
      if (o.action) {
        ids.push(o.action)
        continue
      }
      const [a, b] = wholeSpan(merged.get(o.speech), lines, passageOf, passages, { max })
      // Talk another reel already tells is not told again, not even the rest of it:
      // what is left of a thought after its middle is gone is a fragment.
      if ([...Array(b - a + 1).keys()].some((k) => usedLines.has(a + k))) continue
      for (let k = a; k <= b; k++) usedLines.add(k)
      const m = spanMoment(a, b, lines, duration, firstSpoken ? lead : LEAD)
      firstSpoken = false
      spans.push(m)
      ids.push({ speech: m })
    }
    // A reel meant to be about talk that is all told elsewhere is not a reel.
    if (merged.size && !ids.some((x) => x.speech)) continue
    reels.push({
      kind: typeof r?.kind === 'string' ? r.kind : '',
      why: typeof r?.why === 'string' ? r.why.trim() : '',
      name: typeof r?.name === 'string' ? r.name.trim() : '',
      title: typeof r?.title === 'string' ? r.title.trim() : '',
      ids,
    })
  }
  const used = new Set(spans.map((m) => m.id))
  for (const r of reels) {
    const speechSecs = r.ids.filter((x) => x.speech).reduce((s, x) => s + (x.speech.end - x.speech.start), 0)
    let room = max - speechSecs
    const talk = r.ids.filter((x) => x.speech).map((x) => x.speech)
    const firstTalk = r.ids.findIndex((x) => x.speech)
    const lastTalk = r.ids.findLastIndex((x) => x.speech)
    let hook = false
    let outro = false
    const out = []
    r.ids.forEach((x, i) => {
      if (x.speech) {
        out.push(x.speech.id)
        return
      }
      const c = byId.get(x)
      if (used.has(x) || spans.some((s) => overlaps(s, c))) return
      if (talk.length) {
        // Never between the lines of what is being said; one shot either side,
        // from the same stretch of road; never at the cost of the talk.
        if (i > firstTalk && i < lastTalk) return
        if (i < firstTalk ? hook : outro) return
        if (!talk.some((s) => c.end > s.start - NEAR && c.start < s.end + NEAR)) return
        if (usedLength(c) > room) return
        if (i < firstTalk) hook = true
        else outro = true
      }
      room -= usedLength(c)
      used.add(x)
      out.push(x)
    })
    r.ids = out
    r.speech = speechSecs
  }
  return { reels: reels.filter((r) => r.ids.length), used, extra: spans, spans }
}

// Talk worth a reel without a model: at least this many words, said over at
// least this many seconds. Below it, a passage is filler ("can", "is").
const TALK_WORDS = 12
const TALK_SECONDS = 5

/**
 * The storyboard without a model, on the same principles: the passages with
 * the most said, one per reel, whole or the part that fits from a sentence
 * start, with a short lead-in; action reels only once the talk worth using
 * runs out. Returned as model-shaped reels, so checkBeats holds them to the
 * same rules.
 */
export function fallbackStoryboard({
  lines,
  passages,
  actions,
  candidates = actions,
  count,
  seconds,
  max,
  type = 'mixed',
}) {
  const words = (p) => lines.slice(p.a, p.b + 1).reduce((n, l) => n + l.text.split(/\s+/).filter(Boolean).length, 0)
  const talk = passages
    .filter((p) => words(p) >= TALK_WORDS && p.end - p.start >= TALK_SECONDS)
    .sort((x, y) => words(y) - words(x))
  const reels = []
  for (const p of talk) {
    if (reels.length >= count) break
    let b = p.a
    while (b < p.b && lines[b + 1].end - lines[p.a].start <= max) b++
    reels.push({
      kind: 'observation',
      why: 'the most said in one stretch',
      beats: [b === p.b ? p.id : `${lines[p.a].id}-${lines[b].id}`],
      lead: 2,
      name: '',
    })
  }
  if (reels.length < count) {
    const said = (c) => talk.some((p) => overlaps(p, c))
    const ride = candidates.filter((c) => c.kind === 'action' && !said(c))
    // One riding reel at most: past that, a montage says nothing new.
    for (const ids of pickMoments(ride, { count: 1, seconds, max, type: 'ride' }))
      reels.push({ kind: 'action', beats: ids, name: '' })
  }
  return { reels }
}

const normWord = (w) =>
  String(w ?? '')
    .toLowerCase()
    .replace(/[^a-z'-]/g, '')

/**
 * Spoken cuts made clean: each speech clip split at its long pauses, with its
 * filler words and immediate repeats ("the the") cut out, from the word timings
 * of the clip's subtitles. The reel's lead-in before the first word and the
 * tail after the last stay as they were chosen. Action clips, and speech with
 * no word timings inside, pass through as they are.
 */
export function tightenSpeech(clips, words, { pause = PAUSE_CUT } = {}) {
  const sorted = (words ?? [])
    .filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start)
    .sort((a, b) => a.start - b.start)
  const out = []
  for (const c of clips) {
    const inside =
      c.kind === 'speech' ? sorted.filter((w) => w.start >= c.inTime - 0.05 && w.end <= c.outTime + 0.05) : []
    if (!inside.length) {
      out.push(c)
      continue
    }
    // Pieces of kept words; a dropped word or a long pause starts a new one.
    const pieces = []
    let cur = null
    let prevKept = null
    let dropped = false
    for (const w of inside) {
      const n = normWord(w.text)
      const filler = !n || FILLER.test(n)
      const repeat = prevKept && n && normWord(prevKept.text) === n && w.start - prevKept.end < pause
      if (filler || repeat) {
        dropped = true
        continue
      }
      if (cur && (dropped || w.start - cur.end > pause)) {
        pieces.push(cur)
        cur = null
      }
      if (!cur) cur = { start: w.start, end: w.end }
      else cur.end = w.end
      prevKept = w
      dropped = false
    }
    if (cur) pieces.push(cur)
    if (!pieces.length) continue
    const spans = pieces.map((p, i) => ({
      start: i === 0 ? c.inTime : Math.max(c.inTime, p.start - PIECE_LEAD),
      end: i === pieces.length - 1 ? c.outTime : Math.min(c.outTime, p.end + PIECE_TAIL),
    }))
    // Padding can make neighbours touch: one piece then.
    const merged = []
    for (const s of spans) {
      if (merged.length && s.start <= merged.at(-1).end + 0.05) merged.at(-1).end = Math.max(merged.at(-1).end, s.end)
      else merged.push({ ...s })
    }
    for (const s of merged)
      if (s.end - s.start >= 0.3) out.push({ ...c, inTime: round(s.start), outTime: round(s.end) })
  }
  return out.map((c, i) => ({ ...c, id: `clip-${i}` }))
}

/** Frames labelled by the vision model at `points` ({ id, t }). Never fatal. */
async function labelAt({ model, request, signal, points, what }) {
  const tags = new Map()
  if (!points.length) return { tags, note: `nothing ${what}` }
  // The proxy when there is one: 720p seeks are cheap, 4K HEVC ones are not.
  const file = request.proxy || path.join(projectDir(request.project), 'public', request.source)
  const times = points.map((p) => Math.round(p.t * 10) / 10)
  const { frames, cleanup } = await extractFrames(file, { times, max: VISION_FRAMES, aspect: '9:16' })
  try {
    if (!frames.length) return { tags, note: `no frames ${what}` }
    const { scenes } = await labelChunk({
      model,
      source: request.source,
      chunk: frames,
      signal,
      label: `Looking ${what} (${frames.length} frames)`,
    })
    for (const s of scenes) {
      const i = times.indexOf(s.t)
      const p = i >= 0 ? points[i] : points.find((x) => Math.abs(x.t - s.t) < 0.6)
      if (p) tags.set(p.id, `${s.tag}, ${s.desc}`)
    }
    return { tags, note: `${tags.size} of ${frames.length} ${what}` }
  } finally {
    cleanup()
  }
}

/**
 * What the camera showed just before the biggest passages (the thing a late
 * reaction is about), and at the top action moments. Two vision batches.
 */
async function visionTags({ model, request, signal, passages, actions }) {
  const tags = new Map()
  const notes = []
  const talk = [...passages].sort((a, b) => b.end - b.start - (a.end - a.start)).slice(0, VISION_FRAMES)
  const act = [...actions].sort((a, b) => b.score - a.score).slice(0, VISION_FRAMES)
  for (const [points, what] of [
    [talk.map((p) => ({ id: p.id, t: Math.max(0, p.start - BEFORE) })), 'before the talk'],
    [act.map((c) => ({ id: c.id, t: (c.start + c.end) / 2 })), 'at the action'],
  ]) {
    try {
      const r = await labelAt({ model, request, signal, points, what })
      for (const [k, v] of r.tags) tags.set(k, v)
      notes.push(r.note)
    } catch (err) {
      if (signal?.aborted) throw err
      notes.push(`vision ${what} failed: ${err.message.split('\n')[0]}`)
    }
  }
  return { tags, note: notes.join('; ') }
}

const stamp = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}-${String(Math.floor(s % 60)).padStart(2, '0')}`

export async function makeReels(project, { model, signal, save = true } = {}) {
  const request = JSON.parse(readFileSync(path.join(projectDir(project), '.ave', 'reel-request.json'), 'utf-8'))
  request.project = project
  const { count, seconds, type } = request
  const candidates = request.candidates ?? []
  const min = request.minSeconds ?? seconds
  const max = request.maxSeconds ?? seconds
  const lengthAsk = min === max ? `about ${seconds}s` : `${min}-${max}s (aim for about ${seconds}s)`
  if (!candidates.length && !request.subtitles?.length) throw new Error('the clip has no moment index and no subtitles')

  const duration = request.duration ?? Infinity
  const lines = storyLines(request)
  const passages = passagesOf(lines)
  const actions = candidates
    .filter((c) => c.kind === 'action')
    .sort((a, b) => b.score - a.score)
    .slice(0, SHOWN_ACTIONS)
    .sort((a, b) => a.start - b.start)
  // Every moment a reel may be fitted from: the index, plus the spans the model cuts.
  let pool = candidates
  let planner = 'model'
  let reason = null
  let plans = []
  let vision = { tags: new Map(), note: 'skipped' }
  const account = accountPromptLines(project)
  // Moments the owner ticked make one reel as they are: no storyboard, no vision.
  const picked = Array.isArray(request.picked) ? request.picked.filter((id) => candidates.some((c) => c.id === id)) : []
  if (picked.length) {
    planner = 'picked'
    vision = { tags: new Map(), note: 'not used (moments picked)' }
    plans = [{ ids: picked, name: '', title: '', kind: '', why: '' }]
  } else
    try {
      if (!lines.length && !actions.length) throw new Error('nothing to storyboard')
      progress('Looking at what happened around the talk and the action')
      vision = await visionTags({ model, request, signal, passages, actions })
      progress('Storyboarding the reels from the whole clip')
      const user = [
        ...(account.length ? account : ['Account: not described; pick neutrally.']),
        `Clip: ${request.originalName ?? request.source}, ${Math.round(request.duration)}s, type ${type}.`,
        `Make up to ${count} reel${count === 1 ? '' : 's'} of ${lengthAsk} each: one per unit worth a reel, fewer when the clip does not have that many. Never pad with a weak one.`,
        lines.length
          ? `The whole clip in order: ${passages.length} passages of talk (${lines.length} subtitle lines) and ${actions.length} action moments.`
          : `Nothing is said in this clip; ${actions.length} action moments, in order:`,
        '',
        ...storyboard(lines, actions, vision.tags, passages),
      ].join('\n')
      const raw = await chat({
        model,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: user },
        ],
        schema: REELS_SCHEMA,
        signal,
        label: 'Planning the reels',
      })
      const checked = checkBeats(raw, { lines, actions, count, duration, max, passages })
      plans = checked.reels
      // Index moments over talk the model cut would play its words twice.
      pool = [...candidates.filter((c) => !checked.spans.some((sp) => overlaps(sp, c))), ...checked.extra]
      for (const p of plans) {
        const fit = fitReel(p.ids, pool, { source: request.source, seconds, max, motion: request.motion, duration })
        if (fit.seconds >= Math.min(min, seconds * 0.85)) continue
        // A reel about something said stays about it: it is not padded with
        // riding from elsewhere in the clip. Short is better than off-topic.
        if (p.speech > 0) continue
        // An action reel is topped up from the index, best first.
        const kept = fit.clips.map((c) => c.moment)
        const fill = pool.filter((c) => c.kind === 'action')
        const [more = []] = pickMoments(fill, {
          count: 1,
          seconds: seconds - fit.seconds,
          max: max - fit.seconds,
          type,
          exclude: [...checked.used],
        })
        more.forEach((id) => checked.used.add(id))
        p.ids = [...kept, ...more]
        p.toppedUp = more.length
      }
      if (!plans.length) throw new Error('the model chose no usable beats')
    } catch (err) {
      if (signal?.aborted) throw err
      planner = 'fallback'
      reason = `model not used: ${err.message.split('\n')[0]}`
      const actionIds = candidates.filter((c) => c.kind === 'action')
      const raw = fallbackStoryboard({ lines, passages, actions: actionIds, candidates, count, seconds, max, type })
      const checked = checkBeats(raw, { lines, actions: actionIds, count, duration, max, passages })
      pool = [...candidates.filter((c) => !checked.spans.some((sp) => overlaps(sp, c))), ...checked.extra]
      plans = checked.reels.map((p) => ({ ...p, title: '' }))
      // Nothing usable at all (no talk worth it, no action): the old index pick.
      if (!plans.length) {
        pool = candidates
        plans = pickMoments(candidates, { count, seconds, max, type }).map((ids) => ({ ids, name: '', title: '' }))
      }
    }

  const edits = []
  const stem = (request.originalName ?? request.source).replace(/\.[^.]+$/, '')
  for (const [i, p] of plans.entries()) {
    // Played in the order chosen, but a reel from the fallback is chronological.
    // A picked reel is as long as what was picked (up to ten minutes).
    const fitted = picked.length
      ? fitReel(p.ids, pool, { source: request.source, seconds: 600, max: 600, motion: request.motion, duration })
      : fitReel(p.ids, pool, { source: request.source, seconds, max, motion: request.motion, duration })
    // Silences and fillers out of what is said: a clean story, not the raw take.
    const clips = tightenSpeech(fitted.clips, request.subtitles)
    if (!clips.length) continue
    const got = round(clips.reduce((t, c) => t + (c.outTime - c.inTime), 0))
    const about = [p.kind, p.why].filter(Boolean).join(': ')
    const state = reelEditState({
      clips,
      name:
        p.name ||
        (picked.length ? `Picked ${stamp(fitted.clips[0]?.inTime ?? 0)} - ${stem}` : `Reel ${i + 1} - ${stem}`),
      title: p.title,
      prompt: `Ready-to-post reel ${i + 1} of ${plans.length}, ${lengthAsk}, from ${request.originalName ?? request.source} (${type})${about ? ` - ${about}` : ''}`,
      planner,
      reason: reason ?? (p.toppedUp ? `topped up with ${p.toppedUp} indexed moments` : null),
      clipType: type,
      seconds,
      job: request.job ?? null,
      clip: request.clip ?? null,
      described: account.length > 0,
      style: request.style,
    })
    const saved = save ? await saveEdit(project, state, { signal }) : {}
    edits.push({
      id: saved.filename ? saved.filename.replace(/\.json$/, '') : null,
      name: state.name,
      seconds: got,
      clips: clips.length,
      captions: state.showSubtitles,
      about: about || null,
      state,
    })
  }
  if (!edits.length) throw new Error('no reel could be assembled from the index')
  return { project, model, planner, reason, vision: vision.note, described: account.length > 0, edits }
}
