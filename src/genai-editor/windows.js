// Windowed planning. One planning prompt that carries every transcript grows
// with the recording: a 23-minute talking head made a ~10k-token prompt that a
// local MLX model could not prefill inside its 600s token timeout. Past a size,
// a long recording is planned a few minutes at a time instead: each part is a
// small, self-contained prompt (the brief, that stretch of phrases, and the last
// lines already kept, so a take repeated across a boundary is still dropped)
// that asks only which spans to keep. The parts are joined in order, and the
// usual clean-up (sentence snapping, restarts) runs on the result.

import { chat, progress } from './backend.js'
import { parseSrt } from './clean.js'
import { phraseLines, phrases } from './sentences.js'

const num = (v, d) => (Number(v) > 0 ? Number(v) : d)
/** Characters of phrase lines per part. ~6000 is a few minutes of speech. */
export const WINDOW_CHARS = num(process.env.GENAI_WINDOW_CHARS, 6000)
/** Phrase characters across all transcripts past which a request is planned in parts. */
export const WINDOW_TRIGGER = num(process.env.GENAI_WINDOW_TRIGGER, 10000)

/** Spoken phrases per source, from the raw SRT transcripts. */
export function transcriptPhrases(transcripts) {
  const out = {}
  for (const [src, t] of Object.entries(transcripts ?? {})) if (t) out[src] = phrases(parseSrt(t))
  return out
}

/** How big the phrase lines would be in one prompt. */
export function phraseChars(bySource) {
  return Object.values(bySource).reduce((n, list) => n + phraseLines(list).join('\n').length, 0)
}

/** Split one source's phrases into parts of about `budget` characters, on phrase boundaries. */
export function phraseWindows(list, budget = WINDOW_CHARS) {
  const parts = []
  let cur = []
  let used = 0
  for (const p of list) {
    const len = phraseLines([p])[0].length + 1
    if (cur.length && used + len > budget) {
      parts.push(cur)
      cur = []
      used = 0
    }
    cur.push(p)
    used += len
  }
  // A short tail is not worth a call of its own: it joins the part before.
  if (cur.length && parts.length && used < budget * 0.3) parts[parts.length - 1].push(...cur)
  else if (cur.length) parts.push(cur)
  return parts
}

const WINDOW_SYSTEM = `You are cutting one part of a longer recording for ave, an
automated video editor. You see the editing brief, this part's spoken phrases
with their times (seconds from the start of the source), and the last lines
already kept before this part.

Return the spans of THIS part to keep, in order, as seconds from the start of
the source: {"keep": [{"inTime": 12.3, "outTime": 45.6}]}.
- Keep what the brief wants; drop dead air, false starts and tangents.
- When a line is said more than once (retakes), keep only the best complete
  take, usually the last; also drop a take of a line already kept before this
  part.
- Start a span at a phrase's start and end it at a phrase's end; stay inside
  this part's times.
- An empty list is fine when nothing here belongs in the edit.`

const WINDOW_SCHEMA = {
  type: 'object',
  properties: {
    keep: {
      type: 'array',
      items: {
        type: 'object',
        properties: { inTime: { type: 'number' }, outTime: { type: 'number' } },
        required: ['inTime', 'outTime'],
      },
    },
  },
  required: ['keep'],
}

/**
 * Plan the main track part by part: [{ source, inTime, outTime }] in playback
 * order (sources in the order given, each in time order). Sources without a
 * transcript are left out; the caller decides what to do with them.
 */
export async function planInWindows({ instruction, sources, durations, bySource, model, signal }) {
  const clips = []
  for (const src of sources) {
    const list = bySource[src]
    if (!list?.length) continue
    const parts = phraseWindows(list)
    let tail = []
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      const from = part[0].start
      const to = part.at(-1).end
      progress(`Planning ${src}: part ${i + 1} of ${parts.length}`)
      const user = [
        'Brief:',
        instruction,
        '',
        `Source: ${src}${durations?.[src] ? ` (${durations[src]}s long)` : ''}. Part ${i + 1} of ${parts.length}: ${from.toFixed(2)}s to ${to.toFixed(2)}s.`,
        ...(tail.length
          ? ['', 'Already kept just before this part (do not keep these lines again):', ...tail.map((t) => `  ${t}`)]
          : []),
        '',
        'Phrases in this part:',
        ...phraseLines(part, { indent: '  ' }),
      ].join('\n')
      const raw = await chat({
        model,
        messages: [
          { role: 'system', content: WINDOW_SYSTEM },
          { role: 'user', content: user },
        ],
        schema: WINDOW_SCHEMA,
        signal,
        label: `Planning ${src}, part ${i + 1} of ${parts.length}`,
      })
      const spans = (Array.isArray(raw?.keep) ? raw.keep : [])
        .map((k) => ({ inTime: Math.max(from, Number(k?.inTime)), outTime: Math.min(to, Number(k?.outTime)) }))
        .filter((k) => Number.isFinite(k.inTime) && Number.isFinite(k.outTime) && k.outTime - k.inTime >= 0.3)
        .sort((a, b) => a.inTime - b.inTime)
      for (const k of spans) clips.push({ source: src, inTime: k.inTime, outTime: k.outTime })
      // The last few kept lines carry over, so the next part can drop a repeat.
      const kept = part.filter((p) => spans.some((k) => p.start >= k.inTime - 0.05 && p.end <= k.outTime + 0.05))
      if (kept.length) tail = kept.slice(-3).map((p) => p.text)
    }
  }
  return clips
}
