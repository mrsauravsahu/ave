// An edit asked of a hosted model. It is sent the timeline's subtitles (the .srt
// the editor's export makes), fixed instructions and the operator's request,
// and nothing else: no frames, file names, sources, durations or library. So it
// answers in timeline seconds, the only times it has seen, and the cutting is
// done here.

import { parseSrt, buildSrt } from '../server/lib/srt.js'
import { clipSubtitleLines } from '../server/lib/subtitle-lines.js'
import { clipLen, speedOf } from '../server/lib/clip-speed.js'
import { chatTranscriptOnly } from './backend.js'
import { putClips, saveEdit } from './ave.js'
import { forbidsEdit } from './enhance.js'
import { readEditor, transcriptPath } from './projects.js'

const SYSTEM = `You are ave's video editing assistant. You are given one thing about the video: the
subtitles of the timeline being edited, as an .srt timed in seconds of that
timeline, and the operator's request. You cannot see the footage and know nothing
else about it.

Decide what the request is, in "intent":
- "question": they ask something, or say not to change anything. Answer in
  "answer", from the subtitles only.
- "change": cut, trim or reorder the open timeline.
- "create": make a new, separate edit from it.
For change and create, return "keep": the stretches of the timeline to keep, in
playing order, as {"inTime", "outTime"} in seconds on this timeline.
- A time with no line is footage with no speech. Leave it inside your stretches
  unless the request asks to cut pauses or for a shorter edit.
- Start and end stretches on the times of lines, never inside a line.
- You can only keep, drop and reorder. If the request needs anything else (what
  is on screen, looks, music, on-screen text, other footage), it is a "question":
  say in "answer" that a hosted model only sees the subtitles.
"summary" is one short sentence about the cut. "name", for create, is a title of
2 to 5 words.

Return only this JSON object:
{"intent": "question" | "change" | "create", "answer": "", "name": "", "summary": "", "keep": []}`

const SCHEMA = {
  type: 'object',
  properties: {
    intent: { type: 'string', enum: ['question', 'change', 'create'] },
    answer: { type: 'string' },
    name: { type: 'string' },
    summary: { type: 'string' },
    keep: {
      type: 'array',
      items: {
        type: 'object',
        properties: { inTime: { type: 'number' }, outTime: { type: 'number' } },
        required: ['inTime', 'outTime'],
      },
    },
  },
  required: ['intent'],
}

const NO_LINES =
  'A hosted model is sent only the subtitles of the timeline, and this timeline has none. ' +
  'Put the clips on the timeline and transcribe them, or use a local model.'

const r3 = (t) => Math.round(t * 1000) / 1000
const isMain = (clip) => (clip.track ?? 0) === 0

/** The main track's clips with where each sits on the timeline, as the editor lays them out. */
export function placeMain(clips) {
  let end = 0
  return clips.filter(isMain).map((clip) => {
    const start = end + (clip.gapBefore ?? 0)
    end = start + clipLen(clip)
    return { clip, start, end }
  })
}

/** The timeline's subtitle lines: what the editor's .srt export holds for the whole of it. */
function timelineLines(project, placed) {
  const cache = new Map()
  const entries = (source) => {
    if (!cache.has(source)) cache.set(source, parseSrt(transcriptPath(project, source)))
    return cache.get(source)
  }
  return placed
    .flatMap(({ clip, start }) => (clip.hideSubtitles ? [] : clipSubtitleLines(clip, entries(clip.source), start)))
    .map((l) => ({ start: r3(l.start), end: r3(l.end), text: l.text.trim().replace(/\n\s*\n/g, '\n') }))
    .filter((l) => l.text)
    .sort((a, b) => a.start - b.start)
}

/**
 * The model's spans held to the timeline. For a change (`reach`), a span that
 * runs to the first or last line also takes the footage beyond it: the model was
 * never told it is there, so it cannot have meant to cut it.
 */
export function keptSpans(keep, { lines, total, reach = false, maxSeconds }) {
  const first = lines[0]?.start ?? 0
  const last = Math.max(0, ...lines.map((l) => l.end))
  const spans = []
  for (const k of Array.isArray(keep) ? keep : []) {
    let a = Math.max(0, Number(k?.inTime))
    let b = Math.min(total, Number(k?.outTime))
    if (!(b - a >= 0.1)) continue
    if (reach && a <= first + 0.05) a = 0
    if (reach && b >= last - 0.05) b = total
    const prev = spans.at(-1)
    if (prev && a >= prev[1] - 0.01 && a - prev[1] <= 0.05) prev[1] = b
    else spans.push([a, b])
  }
  if (!maxSeconds) return spans
  let room = maxSeconds
  return spans.flatMap(([a, b]) => {
    const len = Math.min(b - a, room)
    room -= len
    return len >= 0.1 ? [[a, a + len]] : []
  })
}

/** The main track cut down to `spans` (timeline seconds), in that order. */
export function cutMain(placed, spans, stamp = Date.now()) {
  const out = []
  for (const [from, to] of spans) {
    for (const { clip, start, end } of placed) {
      const a = Math.max(from, start)
      const b = Math.min(to, end)
      if (b - a < 0.05) continue
      const speed = speedOf(clip)
      const { gapBefore, filters, ...rest } = clip
      const fromStart = a - start < 0.001
      const whole = fromStart && end - b < 0.001
      // A fade is dropped from a clip that is cut: every piece would dip at both ends.
      const kept = whole ? filters : filters?.filter((f) => f.type !== 'transition')
      out.push({
        ...rest,
        id: `clip-${stamp}-${out.length}`,
        inTime: r3(clip.inTime + (a - start) * speed),
        outTime: r3(clip.inTime + (b - start) * speed),
        ...(kept?.length ? { filters: kept } : {}),
        ...(fromStart && gapBefore ? { gapBefore } : {}),
      })
    }
  }
  return out
}

/** A new edit starts from the cut and the open edit's look: what was timed to the old timeline is left out. */
function newState(current, clips, name, prompt) {
  const { renderIn: _in, renderOut: _out, ...look } = current
  const total = clips.reduce((sum, c) => sum + clipLen(c), 0)
  const audioClips = (current.audioClips ?? [])
    .filter((a) => a.startTime < total)
    .map((a) => ({ ...a, duration: Math.min(a.duration, total - a.startTime) }))
  return { ...look, clips, textOverlays: [], shapes: [], audioClips, showSubtitles: true, name, prompt }
}

/**
 * One request of a hosted model. `mode` is what the caller already decided
 * ('change' or 'create'), or 'auto' to let the model say. A question is answered
 * and nothing is written.
 */
export async function runHosted(
  project,
  instruction,
  { model, mode = 'auto', save = true, apply = true, maxSeconds, signal } = {},
) {
  const answered = (answer) => ({
    project,
    model,
    kind: 'answer',
    answered: true,
    applied: false,
    saved: false,
    answer,
  })
  const current = readEditor(project)
  const placed = placeMain(current.clips ?? [])
  const lines = timelineLines(project, placed)
  if (!lines.length) return answered(NO_LINES)

  const raw = await chatTranscriptOnly({
    model,
    instructions: mode === 'auto' ? SYSTEM : `${SYSTEM}\n\nThe operator has already chosen "${mode}".`,
    transcript: buildSrt(lines),
    request: instruction,
    schema: SCHEMA,
    signal,
    label: 'Asking the model, with the subtitles only',
  })
  if (raw?.intent === 'question' || forbidsEdit(instruction)) {
    return answered(String(raw?.answer ?? '').trim() || 'The model gave no answer.')
  }

  const kind = mode === 'auto' ? (raw?.intent === 'create' ? 'create' : 'change') : mode
  const total = placed.at(-1).end
  const clips = cutMain(placed, keptSpans(raw?.keep, { lines, total, reach: kind === 'change', maxSeconds }))
  if (!clips.length) throw new Error('the model kept nothing of the timeline')
  const summary = typeof raw?.summary === 'string' ? raw.summary : ''
  const duration = r3(clips.reduce((sum, c) => sum + clipLen(c), 0))

  if (kind === 'create') {
    const name =
      String(raw?.name ?? '')
        .trim()
        .slice(0, 60) || 'GenAI edit'
    const state = newState(current, clips, name, instruction)
    const head = { project, model, kind, name, summary, duration, edit: state }
    if (!save) return { ...head, saved: false }
    return { ...head, saved: true, ...(await saveEdit(project, state, { signal })) }
  }

  // Layers, text and music stay where they were, as a local model's change leaves them.
  const state = { ...current, clips: [...clips, ...current.clips.filter((c) => !isMain(c))] }
  const head = { project, model, kind, summary, clips: state.clips, previous: current.clips }
  if (!apply) return { ...head, applied: false }
  return { ...head, applied: true, ...(await putClips(project, state, { signal })) }
}
