// Core of the service. Two jobs, both against the same project and model:
//
//   editProject     propose cut points and write them to the timeline
//   createSavedEdit propose a whole edit — cuts, overlays, subtitles, LUT, name
//                   — and save it under the project's "Edits"
//
// Kept free of HTTP so the CLI (bin/genai-editor) and the HTTP front (server.js)
// run the same path.
//
// The editing method is the video-editing skill's Layer 2: transcribe, find the
// dead sections (pauses, tangents, repeated takes), plan structure, then emit an
// edit decision list. The value is compression, not generation, so the model
// only ever cuts real footage and frames it.

import { copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { putClips, saveEdit } from './ave.js'
import { chat, isHostedModel } from './backend.js'
import { runHosted } from './hosted.js'
import { buildSceneIndex, sceneBlock } from './scenes.js'
import { detectBeats } from './beats.js'
import { loadWords, phraseLines, phrases, tidyCuts } from './sentences.js'
import {
  listSources,
  probeDuration,
  projectDir,
  readEditor,
  readTranscript,
  readAspect,
  sourceDurations,
  originalName,
} from './projects.js'
import { bringInLibraryClips, libraryBlock, listLibraryClips } from './library.js'
import { readAve, backgroundMusicOf } from '../server/lib/ave-project.js'
import { accountPromptLines } from '../server/lib/accounts.js'
import { resolveLut } from '../server/lib/luts.js'
import { enhanceWanted, readIntent, storyboardRequest } from './enhance.js'
import { WINDOW_TRIGGER, phraseChars, planInWindows, transcriptPhrases } from './windows.js'

export const DEFAULT_MODEL = () => process.env.AVE_GENAI_MODEL || process.env.GENAI_MODEL || 'qwen3.8:27b-mlx'

// The clip library as extra footage. A project ask is scoped to the project's
// own clips: the library is offered only when the request asks for footage from
// outside it, because the model picks a library clip by filename and length
// alone, so the pool is worth its context only when it was asked for. The
// landing page's project generator is the other case, and asks for it outright.
// GENAI_LIBRARY overrides both ways ("0" never, "1" always), and
// GENAI_LIBRARY_MAX bounds how many clips the model is shown.
const libraryMax = () => {
  const n = Number(process.env.GENAI_LIBRARY_MAX)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 200
}

const LIBRARY_ASK_RE =
  /\b(library|b-?roll|stock footage|any (?:clip|clips|shot|shots|footage)|other (?:clip|clips|shot|shots|footage)|additional (?:clip|clips|shot|shots|footage)|more (?:clip|clips|shot|shots|footage))\b/i

/** Does a request ask to reach outside the project's own clips? */
export function libraryAskedFor(instruction) {
  return LIBRARY_ASK_RE.test(String(instruction ?? ''))
}

/** The request's scope, after the environment override. */
const libraryWanted = (asked) => {
  const mode = (process.env.GENAI_LIBRARY ?? '').trim()
  if (mode === '0') return false
  if (mode === '1') return true
  return Boolean(asked)
}

// A ceiling on the assembled cut, so a "reel-length" request cannot come back
// long. Unset means no cap; a request can also pass one explicitly.
const envMaxSeconds = () => {
  const n = Number(process.env.GENAI_MAX_SECONDS)
  return Number.isFinite(n) && n > 0 ? n : null
}

// Mirrors SUBTITLE_POS_DEFAULT / TEXT_POS_DEFAULT in src/ui/src/lib/api.ts. The
// server fills subtitlePos in on read, but a saved edit is a standalone file,
// so it carries its own.
const SUBTITLE_POS = { top: 67, margin: 0, size: 96, halign: 'centre' }
const TEXT_POS = { top: 34, margin: 0, size: 60, halign: 'centre' }

// The opening title card draws with faces distinct from the per-clip labels, so
// the card reads as designed rather than as one more label. Both are faces the
// renderer's fontconfig already has.
const TITLE_FONT = 'Bowlby One'
const HANDLE_FONT = 'Space Mono'

const CLIP_FILTERS_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      type: { type: 'string', enum: ['lut', 'crop', 'transition', 'animation', 'overlay'] },
      lut: { type: 'string' },
      aspectRatio: { type: 'string' },
      stretch: { type: 'boolean' },
      kind: { type: 'string' },
      duration: { type: 'number' },
      start: { type: 'number' },
      end: { type: 'number' },
      source: { type: 'string' },
      position: { type: 'string' },
      size: { type: 'number' },
      shape: { type: 'string' },
    },
    required: ['type'],
  },
}

const CLIP_LAYOUT_SCHEMA = {
  type: 'object',
  properties: {
    x: { type: 'number' },
    y: { type: 'number' },
    width: { type: 'number' },
    height: { type: 'number' },
  },
  required: ['x', 'y', 'width', 'height'],
}

const CLIPS_SCHEMA = {
  type: 'object',
  properties: {
    clips: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          source: { type: 'string' },
          inTime: { type: 'number' },
          outTime: { type: 'number' },
          label: { type: 'string' },
          track: { type: 'number' },
          assembledInTime: { type: 'number' },
          assembledOutTime: { type: 'number' },
          layout: CLIP_LAYOUT_SCHEMA,
          filters: CLIP_FILTERS_SCHEMA,
        },
        required: ['source', 'inTime', 'outTime'],
      },
    },
    summary: { type: 'string' },
  },
  required: ['clips', 'summary'],
}

const EDIT_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    summary: { type: 'string' },
    showSubtitles: { type: 'boolean' },
    clips: CLIPS_SCHEMA.properties.clips,
    textOverlays: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          inTime: { type: 'number' },
          outTime: { type: 'number' },
          top: { type: 'number' },
        },
        required: ['text', 'inTime', 'outTime'],
      },
    },
    labelTop: { type: 'number' },
    musicVolume: { type: 'number' },
  },
  required: ['name', 'clips', 'summary'],
}

const EDIT_METHOD = `Work the way a human editor does on a long recording:
- read the transcripts, find the strongest moments and the through-line,
- cut the dead weight first — pauses, tangents, repeated takes, throat-clearing,
- keep the timeline in an order that tells a story,
- cut on speech when a transcript exists; never leave a clip sitting on silence.
- when the transcripts are missing or say nothing useful, do NOT collapse the
  edit to a single source: assemble it from several sources in the order they
  were captured, taking the liveliest stretch of each, so the cut actually
  travels through the material.`

function loadSkillPrompt() {
  try {
    const raw = readFileSync(path.resolve(import.meta.dirname, 'SKILL.md'), 'utf-8')
    // Drop YAML frontmatter if present.
    return raw.replace(/^---\n[\s\S]*?\n---\n*/, '').trim()
  } catch {
    return ''
  }
}
const SKILL_PROMPT = loadSkillPrompt()

const CLIPS_SYSTEM = `You are an automated video editor for a project called ave.

You are given the project's source videos, each with its duration and, when one
exists, a subtitle transcript. You are given the timeline currently in the
editor and one request from the operator.

Return the full timeline as a JSON object: {"clips": [...], "summary": "..."}.

${EDIT_METHOD}

Rules:
- Every clip's "source" must be one of the given source filenames or library clip
  names, verbatim.
- Library clips are extra footage, not yet in the project: name one and it is
  copied into the project for you. They are offered only when this request calls
  for footage from outside the project, so use them where the request asks for
  them and keep the project's own sources for the rest.
- inTime and outTime are seconds from the start of that source, outTime > inTime.
- Stay within [0, duration]. Never exceed a source's duration.
- The clips array is the final timeline, in order. To leave the timeline as it
  is, return the current clips unchanged.
- When the request describes two sources happening at the same time (for example
  a talking-head camera source plus a screen-recording source), put the primary
  source on track 0 and the secondary source on track 1 with "track": 1,
  "assembledInTime" and "assembledOutTime" set to the time span it should cover
  on the main timeline. This creates a picture-in-picture layer.
- Decide cut points only. Do not invent sources, overlays, audio or effects.
- Cut at sentence boundaries; never leave a clip ending mid-sentence.
- "summary" is one short sentence describing the cut, for a human to read.

When the request is for a polished 16:9 YouTube video, first call the tools for
silences, repeated speech, and source sync, then build the cut with a title
card, burnt subtitles, and the talking-head + screencast layout described below.

${SKILL_PROMPT}`

const EDIT_SYSTEM = `You are an automated video editor for a project called ave. You
produce a complete, saveable edit — the entry that appears under "Edits" on the
project page.

You are given the project's source videos with durations and transcripts, and one
request.

Return JSON: {"name", "clips", "textOverlays", "showSubtitles", "summary"}.

${EDIT_METHOD}

clips:
- Every "source" must be one of the given source filenames or library clip names,
  verbatim.
- Library clips are extra footage, not yet in the project: each one you name is
  copied in for you. Prefer the project's own sources for the beats the request
  describes, and use the library to add cuts the project does not have — more
  variety, more coverage, or the other footage the request asks for.
- inTime and outTime are seconds from the start of that source, outTime > inTime,
  inside [0, duration]. The array is the final timeline, in order.
- If the request names a target length, the sum of (outTime - inTime) across all
  clips must equal it, within a second.
- Cut at the right time, not from the start: hang each clip on the second where
  the moment actually happens. Starting at 0 is a last resort, never a habit.
- Vary the clip lengths: let each moment run as long as it stays interesting —
  a quick beat can be a second, a held shot five — and never pad a clip just to
  make it match the one before it. When the edit is scored to a song, the cut
  points are moved onto the song's beats afterwards, so give each shot a rough
  hold and let the lengths differ. Prefer the moment that shows the action over
  one that just faces the camera.
- When the request describes two sources happening at the same time (for example
  a talking-head camera source plus a screen-recording source), put the primary
  source on track 0 and the secondary source on track 1 with "track": 1,
  "assembledInTime" and "assembledOutTime" set to the time span it should cover
  on the main timeline. This creates a picture-in-picture layer.
- Every clip also carries a "label" — the line shown on screen while that clip
  plays, returned as a field of that clip object. Write it the way a person
  would caption the moment: a few words, warm and specific ("stuck in traffic",
  "first sip"), never a bare generic noun. "City", "Ride", "Coffee" are notes to
  yourself, not something you would put on a friend's screen — name the moment.

textOverlays (may be empty):
- Short on-screen text — a title, a name, a one-line label. Not a transcript.
- inTime and outTime are seconds on the ASSEMBLED timeline (0 = the start of the
  edit, not of a source). Keep them inside the total cut length.
- At most 4. Keep each under 60 characters.
- When the request asks for a title screen or an opening title, make one here:
  the first overlay, over the opening 1-3 seconds, with wording of your own
  choosing. The per-clip labels are separate — do not repeat the title as one.
- Each overlay may set "top": where it sits, as % of the frame height from
  the top (about 10 near the top, 34 the default, 80 near the bottom). Two lines
  of one title get different tops (for example 30 and 38) so they do not overlap.

labelTop (optional): where the per-clip labels sit, on the same scale. Set it
when the request says where the labels go ("at the bottom" is about 80).

musicVolume (optional, 0-1): the level of the music bed. 1 when the request says
the music leads or the edit is cut to a song; omit it for a quiet bed under the
footage.

name: a short human title for this edit, 2-5 words, no quotes.

filters (optional, per clip):
- Use "lut" to set the grade for a clip.
- Use "crop" to reframe a clip to 9:16, 4:5, 1:1, 4:3, or 16:9.
- Clips cut straight from one to the next: no transition is the default. Use
  "transition" {"kind": "fade"|"crossfade", "duration": 0.3} only when the
  request asks for fades or transitions.
- Use "animation" {"kind": "zoom-in"|"zoom-out"|"pan-left"|"pan-right"} on a clip.

showSubtitles: true to burn the auto subtitles on, unless the request says not to.

${SKILL_PROMPT}

For a polished 16:9 YouTube video: open with a title card, keep subtitles on,
cut silences and repeated takes at sentence boundaries, and use the
sync/clean tools first.

Talking-head + screencast layout:
- Put the camera on track 0 for the whole edit so audio and subtitles stay continuous.
- When the screencast has meaningful content, add the screencast on track 1 with
  a full-screen layout (e.g. \`{ x: 0, y: 0, width: 100, height: 100 }\`) to hide
  the track-0 camera visually, and add a small muted talking-head overlay on
  track 2 (e.g. \`{ x: 72, y: 68, width: 25, height: 25 }\`) so the speaker stays
  visible.
- When the screen is empty, use no overlays; track 0 camera fills the frame.

short-form (Reel / Shorts / TikTok): the first 1-3 seconds are the hook — open on
the strongest moment and put the title card there. A reel is 15-30 seconds
(never over 30 unless the request names a longer length) made of quick cuts:
most clips 1-4 seconds, none over 5. Choose only the best few moments.
Keep it tight and loopable.

summary: one short sentence describing the edit, for a human to read.`

function toSeconds(t) {
  const [hms, ms] = t.replace(',', '.').split('.')
  const parts = hms.split(':').map(Number)
  const [h, m, s] = parts.length === 3 ? parts : [0, parts[0], parts[1]]
  return h * 3600 + m * 60 + s + (ms ? Number(ms) / 1000 : 0)
}

function parseSrtSegments(content) {
  const blocks = content.trim().split(/\n\s*\n/)
  const entries = []
  for (const block of blocks) {
    const lines = block.trim().split('\n')
    const timeLine = lines.find((l) => l.includes('-->'))
    if (!timeLine) continue
    const [startStr, endStr] = timeLine.split('-->').map((s) => s.trim())
    const text = lines
      .slice(lines.indexOf(timeLine) + 1)
      .filter((l) => !/^\d+$/.test(l.trim()))
      .join(' ')
      .trim()
    if (!text) continue
    entries.push({
      start: toSeconds(startStr),
      end: toSeconds(endStr),
      text,
    })
  }
  return entries
}

function silenceGaps(segments, duration, threshold = 0.5) {
  const gaps = []
  let prevEnd = 0
  for (const seg of segments) {
    if (seg.start - prevEnd >= threshold) {
      gaps.push({ start: prevEnd, end: seg.start })
    }
    prevEnd = Math.max(prevEnd, seg.end)
  }
  if (duration && duration - prevEnd >= threshold) {
    gaps.push({ start: prevEnd, end: duration })
  }
  return gaps
}

// Characters of phrase lines per source in a planning prompt. About 24,000
// covers a 25-minute talking head; GENAI_TRANSCRIPT_BUDGET lowers it when a slow
// local model cannot prefill that much in time.
const TRANSCRIPT_BUDGET =
  Number(process.env.GENAI_TRANSCRIPT_BUDGET) > 0 ? Number(process.env.GENAI_TRANSCRIPT_BUDGET) : 24000

function sourceBlock({ sources, durations, transcripts, project }) {
  const lines = ['Sources:']
  for (const s of sources) {
    const d = durations[s]
    const original = originalName(project, s)
    lines.push(
      `- ${s} (${d == null ? 'duration unknown' : `${d}s`})${original && original !== s ? ` [original filename: ${original}]` : ''}`,
    )
    const t = transcripts[s]
    if (t) {
      // Phrases, not words: a word-level transcript as one line per word ran a
      // 23-minute recording past what a local model prefills in time, and the
      // cap that kept it short hid all but the first few minutes.
      const segments = phrases(parseSrtSegments(t))
      if (segments.length) {
        lines.push('  transcript segments (use these timestamps for every cut):')
        lines.push(...phraseLines(segments, { budget: TRANSCRIPT_BUDGET, indent: '    ' }))
        const silences = silenceGaps(segments, d)
        if (silences.length) {
          lines.push('  long pauses (cut these out):')
          for (const g of silences) {
            lines.push(`    ${g.start.toFixed(2)}s - ${g.end.toFixed(2)}s`)
          }
        }
      } else {
        lines.push('  transcript:')
        for (const line of t.split('\n')) lines.push(`    ${line}`)
      }
    } else {
      lines.push('  transcript: (none — infer cuts from the source duration and request)')
    }
  }
  return lines
}

/** "Project: <name>", and what its account posts when that is described. */
function projectLines(project) {
  return [`Project: ${project}`, ...accountPromptLines(project), '']
}

function userMessage({
  project,
  instruction,
  sources,
  durations,
  transcripts,
  current,
  library = [],
  aspect,
  showCurrent = true,
}) {
  const lines = [...projectLines(project), ...sourceBlock({ sources, durations, transcripts, project })]
  if (library.length) lines.push('', ...libraryBlock(library))
  if (aspect) {
    lines.push(
      '',
      `Output framing: ${aspect} band in a vertical reel canvas. Every clip is`,
      `centre-cropped to ${aspect} when rendered — judge the shot that survives`,
      `the crop, not the edges the viewer will never see.`,
    )
  }
  // A whole edit is a fresh proposal built from the sources alone. Handing the
  // model the timeline already in the editor makes it echo that timeline back —
  // at temperature 0.2, identically on every request — which is not an edit. Only
  // the incremental clips mode, which is asked to adjust what is already there,
  // is shown the current clips.
  if (showCurrent) {
    lines.push('', 'Current clips:', current.clips.length ? JSON.stringify(current.clips) : '(none)')
  }
  lines.push('', `Request: ${instruction}`)
  return lines.join('\n')
}

/**
 * Keep only clips the project can actually render: known source, real numbers,
 * ordered times, inside the source. Anything else is dropped rather than
 * passed through, so a hallucinated filename can never reach ave.json.
 */
export function normalize(raw, { sources, durations }) {
  const allowed = new Set(sources)
  const clips = []
  for (const c of Array.isArray(raw?.clips) ? raw.clips : []) {
    if (!c || typeof c.source !== 'string' || !allowed.has(c.source)) continue
    let inTime = Number(c.inTime)
    let outTime = Number(c.outTime)
    if (!Number.isFinite(inTime) || !Number.isFinite(outTime)) continue

    const dur = durations[c.source]
    inTime = Math.max(inTime, 0)
    outTime = Math.max(outTime, 0)
    if (dur != null) {
      inTime = Math.min(inTime, dur)
      outTime = Math.min(outTime, dur)
    }
    if (outTime - inTime < 0.1) continue

    const track = typeof c.track === 'number' && Number.isFinite(c.track) && c.track >= 0 ? Math.floor(c.track) : 0
    const assembledInTime =
      typeof c.assembledInTime === 'number' && Number.isFinite(c.assembledInTime)
        ? Math.max(0, c.assembledInTime)
        : undefined
    const assembledOutTime =
      typeof c.assembledOutTime === 'number' && Number.isFinite(c.assembledOutTime)
        ? Math.max(assembledInTime ?? 0, c.assembledOutTime)
        : undefined
    const layout = normalizeClipLayout(c.layout)
    const clip = {
      id: `clip-${clips.length}`,
      source: c.source,
      inTime: Math.round(inTime * 1000) / 1000,
      outTime: Math.round(outTime * 1000) / 1000,
      // Optional: one or two words shown on screen while that clip plays.
      label: typeof c.label === 'string' ? c.label.trim().slice(0, 60) : undefined,
      // Optional: effects on just this cut. Validated here so an invented LUT or
      // ratio never reaches the project; the renderer applies what survives.
      filters: normalizeClipFilters(c.filters),
    }
    if (c.muted === true) clip.muted = true
    if (track > 0) {
      clip.track = track
      clip.assembledInTime = assembledInTime
      clip.assembledOutTime = assembledOutTime
      if (layout) clip.layout = layout
    }
    clips.push(clip)
  }
  return clips
}

/** Clamp a layout value to sane percentage bounds. */
function pct(v) {
  return Math.min(100, Math.max(0, Number(v) || 0))
}

/** Clean a track > 0 clip's layout, keeping only what the renderer can apply. */
function normalizeClipLayout(raw) {
  if (!raw || typeof raw !== 'object') return undefined
  const width = pct(raw.width)
  const height = pct(raw.height)
  if (width < 1 || height < 1) return undefined
  return {
    x: pct(raw.x),
    y: pct(raw.y),
    width,
    height,
  }
}

/**
 * The filter vocabulary the renderer understands. Kept in step with
 * src/server/lib/clip-filters.js by hand: the genai service runs standalone with no
 * dependencies, so it does not import the server's copy.
 */
const CROP_RATIOS = new Set(['9:16', '4:5', '1:1', '4:3', '16:9'])

/** Clean a clip's filter list, keeping only what the renderer can apply. */
function normalizeClipFilters(list) {
  const out = []
  for (const f of Array.isArray(list) ? list : []) {
    if (!f || typeof f !== 'object') continue
    const type = typeof f.type === 'string' ? f.type.trim().toLowerCase() : ''
    if (type === 'lut' && typeof f.lut === 'string' && f.lut.trim()) {
      out.push({ type: 'lut', lut: f.lut.trim() })
    } else if (type === 'crop' && CROP_RATIOS.has(f.aspectRatio)) {
      out.push({ type: 'crop', aspectRatio: f.aspectRatio, stretch: f.stretch === true })
    } else if (type === 'transition' && typeof f.kind === 'string') {
      out.push({
        type: 'transition',
        kind: f.kind,
        duration: Number(f.duration) || 0.3,
      })
    } else if (type === 'animation' && typeof f.kind === 'string') {
      out.push({
        type: 'animation',
        kind: f.kind,
        start: Number(f.start) || 0,
        end: Number(f.end) || 1,
      })
    } else if (type === 'overlay' && typeof f.source === 'string' && f.source.trim()) {
      const position = ['bottom-right', 'bottom-left', 'top-right', 'top-left'].includes(f.position)
        ? f.position
        : 'bottom-right'
      const shape = f.shape === 'circle' ? 'circle' : 'rect'
      out.push({
        type: 'overlay',
        source: f.source.trim(),
        position,
        size: Math.min(Math.max(Number(f.size) || 0.3, 0.1), 0.8),
        shape,
      })
    }
  }
  return out.length ? out : undefined
}

/** A `top` the model gave (% of the frame height), clamped; nothing when absent. */
function topOf(v) {
  const n = Number(v)
  return v != null && Number.isFinite(n) ? { top: Math.min(Math.max(n, 0), 92) } : {}
}

/** Overlays live on the assembled timeline, so they are clamped to it. */ export function normalizeOverlays(
  raw,
  total,
) {
  const overlays = []
  for (const o of Array.isArray(raw?.textOverlays) ? raw.textOverlays : []) {
    const text = typeof o?.text === 'string' ? o.text.trim().slice(0, 60) : ''
    if (!text) continue
    let inTime = Number(o.inTime)
    let outTime = Number(o.outTime)
    if (!Number.isFinite(inTime) || !Number.isFinite(outTime)) continue
    inTime = Math.min(Math.max(inTime, 0), total)
    outTime = Math.min(Math.max(outTime, 0), total)
    if (outTime - inTime < 0.2) continue
    overlays.push({
      id: `text-${overlays.length}`,
      text,
      inTime: Math.round(inTime * 1000) / 1000,
      outTime: Math.round(outTime * 1000) / 1000,
      pos: { ...TEXT_POS, ...topOf(o.top) },
    })
    if (overlays.length >= 4) break
  }
  return overlays
}

/**
 * Hold the cut under maxSeconds: keep whole clips while they fit, trim the one
 * that overruns, drop the rest. Deterministic, so "a 10 second reel" is always
 * 10 seconds or less no matter what the model returned.
 */
export function capDuration(clips, maxSeconds) {
  if (!maxSeconds || maxSeconds <= 0) return clips
  const out = []
  let used = 0
  for (const c of clips) {
    const remaining = maxSeconds - used
    if (remaining < 0.5) break
    const len = c.outTime - c.inTime
    if (len <= remaining) {
      out.push({ ...c, id: `clip-${out.length}` })
      used += len
    } else {
      const outTime = Math.round((c.inTime + remaining) * 1000) / 1000
      out.push({ ...c, id: `clip-${out.length}`, outTime })
      break
    }
  }
  return out
}

// Song-aligned cuts.
//
// When an edit is scored to a track, the cut points should land on that track's
// beats. The model cannot hear the song, and a fixed BPM grid is wrong for any
// song that is not exactly that tempo — worse, snapping every clip's length to a
// whole number of the same unit is what made every genai cut come out the same
// length. So the beats are detected from the song instead (beats.js) and each
// cut boundary is moved onto the nearest beat. Shots of different lengths stay
// different: the model's rough hold decides how many beats each one covers.

/** Whether the operator asked for cuts on the beat / to the song. */
const BEAT_WORDS =
  /\b(beats?|bpm|tempo|rhythm|song|soundtrack|music|track|on\s+the\s+beat|to\s+the\s+(?:beat|music|track|song))\b/i
export function beatSyncRequested(instruction) {
  return BEAT_WORDS.test(String(instruction ?? ''))
}

/**
 * The beat times (seconds) to lay the cuts on: detected from the project's music
 * bed, or from its first source's audio when there is no bed (a beat request
 * against speech finds nothing and falls back to a plain grid). Falls back to
 * evenly spaced beats at GENAI_BPM (default 120) when nothing can be read.
 */
async function projectBeats(project, sources, total) {
  const music = locateMusic(project)
  const file = music
    ? path.join(projectDir(project), 'public', music)
    : sources[0]
      ? path.join(projectDir(project), 'public', sources[0])
      : null
  if (file) {
    const detected = await detectBeats(file)
    if (detected?.beats?.length >= 2) return detected.beats
  }
  return fallbackBeats(total)
}

// A last-resort grid for a beat request with no song to read.
function fallbackBeats(total, bpm = Number(process.env.GENAI_BPM)) {
  const tempo = Number.isFinite(bpm) && bpm > 0 ? bpm : 120
  const step = 60 / tempo
  const beats = []
  for (let t = 0; total == null || t <= total + step; t += step) beats.push(t)
  return beats
}

/**
 * Re-time the edit so every cut lands on a beat of the song. The model still
 * chooses what each shot shows and roughly how long it holds; each cut boundary
 * is moved to the nearest beat of the track, so the cuts follow the song instead
 * of a fixed grid — and shots hold for different numbers of beats, rather than
 * all being rounded to one common length. A clip never extends past its source.
 */
export function retimeToBeats(clips, { beats, durations }) {
  if (!Array.isArray(beats) || beats.length < 2) return clips
  let cursor = 0 // assembled time of the previous cut (a beat, or 0)
  return clips.map((c) => {
    const desired = cursor + Math.max(c.outTime - c.inTime, 0.001)
    const end = nearestBeatAfter(beats, desired, cursor)
    const available = (durations[c.source] ?? Infinity) - c.inTime
    let len = end - cursor
    if (len > available) len = available // never run past the source
    if (!(len > 0)) len = Math.min(available, 0.5) // degenerate guard
    cursor += len
    return { ...c, outTime: Math.round((c.inTime + len) * 1000) / 1000 }
  })
}

// The beat closest to `desired` that is still after `after`, so a clip is never
// zero-length; `desired` itself when no beat qualifies.
function nearestBeatAfter(beats, desired, after) {
  let best = null
  for (const b of beats) {
    if (b <= after + 0.01) continue
    if (best === null || Math.abs(b - desired) < Math.abs(best - desired)) best = b
  }
  return best ?? desired
}

/**
 * One short overlay per clip, spanning that clip on the assembled timeline —
 * the clip's "label". This is what "text for every clip" means: each card sits
 * over the shot it belongs to, and none of the model's timeline math can misplace
 * them. Empty when the model returned no labels; callers fall back then.
 */
export function labelOverlays(clips, top) {
  const overlays = []
  let cursor = 0
  for (const c of clips) {
    const len = c.outTime - c.inTime
    if (typeof c.label === 'string' && c.label.trim()) {
      overlays.push({
        id: `text-${overlays.length}`,
        text: c.label.trim().slice(0, 60),
        inTime: Math.round(cursor * 1000) / 1000,
        outTime: Math.round((cursor + len) * 1000) / 1000,
        pos: { ...TEXT_POS, ...topOf(top) },
      })
    }
    cursor += len
  }
  return overlays
}

// Do two overlays' spans collide? A label that would sit on a card is dropped,
// so a title screen and the per-clip labels never stack.
function overlaps(a, b) {
  return a.inTime < b.outTime - 0.001 && b.inTime < a.outTime - 0.001
}

/**
 * Keep the model's own cards — a title screen it was asked to make comes back in
 * textOverlays — and add the per-clip labels that do not sit on one. Re-numbered
 * so the ids stay unique on the combined timeline. Empty when there is nothing to
 * show.
 */
export function mergeOverlays(cards, labels) {
  const out = []
  for (const c of cards) out.push({ ...c, id: `text-${out.length}` })
  for (const l of labels) {
    if (cards.some((c) => overlaps(c, l))) continue
    out.push({ ...l, id: `text-${out.length}` })
  }
  return out
}

/**
 * A title card over the opening clip: the edit's title, then the handle beneath
 * it. Both live inside the first clip's span so the card clears the screen before
 * the next cut. Empty when no title is given.
 */
export function titleOverlays(title, handle, firstLen) {
  const out = []
  const outTime = Math.round(Math.min(firstLen, 3) * 1000) / 1000
  if (title) {
    out.push({
      id: 'text-title',
      text: title,
      inTime: 0,
      outTime,
      pos: { top: 22, margin: 0, size: 128, halign: 'centre' },
      font: TITLE_FONT,
    })
  }
  if (handle) {
    out.push({
      id: 'text-handle',
      text: /^@/.test(handle) ? `with ${handle}` : handle,
      inTime: 0,
      outTime,
      pos: { top: 32, margin: 0, size: 52, halign: 'centre' },
      font: HANDLE_FONT,
    })
  }
  return out
}

async function gather(project, { library = false } = {}) {
  const sources = listSources(project)
  const durations = await sourceDurations(project, sources)
  const current = readEditor(project)
  // Read whole: sourceBlock condenses it to phrases and caps that.
  const transcripts = Object.fromEntries(sources.map((s) => [s, readTranscript(project, s, { maxChars: Infinity })]))
  // The library is candidate footage. Clips already in the project are excluded,
  // so a name can never mean two different files.
  const clips = library ? await listLibraryClips({ exclude: sources, max: libraryMax() }) : []
  if (!sources.length && !clips.length) {
    // The one case worth explaining rather than just failing: an empty project
    // has nothing to cut at all.
    throw new Error(`no source videos in project "${project}" — add footage, or ask for footage from the clip library`)
  }
  return { sources, durations, current, transcripts, library: clips }
}

/**
 * What a clip may name in its "source": the project's files plus the library
 * clips, with the durations of both. `byName` resolves a library name back to the
 * clip it came from, so the ones an edit picks can be copied in.
 */
/**
 * Put the model's cuts on whole words and sentences and drop false starts it
 * left in (sentences.js). Models are told to cut at sentence boundaries but
 * still clip words and end mid-thought, so this is not left to the prompt.
 */
function tidy(project, clips, durations) {
  const words = Object.fromEntries([...new Set(clips.map((c) => c.source))].map((s) => [s, loadWords(project, s)]))
  return tidyCuts(clips, words, { durations })
}

function renderable({ sources, durations, library }) {
  if (!library.length) return { sources, durations, byName: new Map() }
  return {
    sources: [...sources, ...library.map((c) => c.name)],
    durations: { ...durations, ...Object.fromEntries(library.map((c) => [c.name, c.duration])) },
    byName: new Map(library.map((c) => [c.name.toLowerCase(), c])),
  }
}

/**
 * The planner's answer: one call when the transcripts are small, or, for a long
 * recording, the main track planned part by part (windows.js) so no prompt
 * outgrows what a local model can prefill. Windowed plans come back in the same
 * { clips, summary } shape; titles and text come from the storyboard.
 */
async function planOrWindows({ instruction, sources, durations, transcripts, model, signal }, single) {
  const bySource = transcriptPhrases(transcripts)
  if (phraseChars(bySource) <= WINDOW_TRIGGER) return single()
  const clips = await planInWindows({ instruction, sources, durations, bySource, model, signal })
  const parts = new Set(clips.map((c) => c.source)).size
  return {
    clips,
    summary: `Planned the long recording in parts: kept ${clips.length} span${clips.length === 1 ? '' : 's'} across ${parts} source${parts === 1 ? '' : 's'}.`,
  }
}

export async function proposeEdit(project, instruction, { model = DEFAULT_MODEL(), maxSeconds, library, signal } = {}) {
  const withLibrary = libraryWanted(library ?? libraryAskedFor(instruction))
  const {
    sources,
    durations,
    current,
    transcripts,
    library: libraryClips,
  } = await gather(project, { library: withLibrary })
  const all = renderable({ sources, durations, library: libraryClips })

  const raw = await planOrWindows({ project, instruction, sources, durations, transcripts, model, signal }, () =>
    chat({
      model,
      messages: [
        { role: 'system', content: CLIPS_SYSTEM },
        {
          role: 'user',
          content: userMessage({
            project,
            instruction,
            sources,
            durations,
            transcripts,
            current,
            library: libraryClips,
          }),
        },
      ],
      schema: CLIPS_SCHEMA,
      signal,
    }),
  )
  let clips = normalize(raw, { sources: all.sources, durations: all.durations })
  if (!clips.length) throw new Error('the model produced no usable clips')
  clips = tidy(project, clips, all.durations)
  clips = capDuration(clips, maxSeconds ?? envMaxSeconds())
  return {
    clips,
    summary: typeof raw?.summary === 'string' ? raw.summary : '',
    previous: current.clips,
    libraryByName: all.byName,
    model,
  }
}

/** A whole edit document, ready to save as an ave-edit snapshot. */
export async function proposeSavedEdit(
  project,
  instruction,
  { model = DEFAULT_MODEL(), maxSeconds, library, signal } = {},
) {
  const withLibrary = libraryWanted(library ?? libraryAskedFor(instruction))
  const {
    sources,
    durations,
    current,
    transcripts,
    library: libraryClips,
  } = await gather(project, { library: withLibrary })
  const all = renderable({ sources, durations, library: libraryClips })

  const raw = await planOrWindows({ project, instruction, sources, durations, transcripts, model, signal }, () =>
    chat({
      model,
      messages: [
        { role: 'system', content: EDIT_SYSTEM },
        {
          role: 'user',
          content: userMessage({
            project,
            instruction,
            sources,
            durations,
            transcripts,
            current,
            library: libraryClips,
            showCurrent: false,
          }),
        },
      ],
      schema: EDIT_SCHEMA,
      signal,
    }),
  )
  let clips = normalize(raw, { sources: all.sources, durations: all.durations })
  if (!clips.length) throw new Error('the model produced no usable clips')
  // Score the cuts to the song: when the project has a music bed the edit is
  // played over, re-time the cuts onto that track's beats. Only move them when
  // there is something to move them onto (a bed), or when the operator asked.
  // Otherwise the cuts follow the speech, so they go on whole sentences.
  const music = locateMusic(project)
  if (music || beatSyncRequested(instruction)) {
    const rough = clips.reduce((sum, c) => sum + (c.outTime - c.inTime), 0)
    clips = retimeToBeats(clips, { beats: await projectBeats(project, sources, rough), durations })
  } else {
    clips = tidy(project, clips, all.durations)
  }
  clips = capDuration(clips, maxSeconds ?? envMaxSeconds() ?? (await songLength(project, music, instruction)))

  const total = clips.reduce((sum, c) => sum + (c.outTime - c.inTime), 0)
  // The model's own overlays (a title screen it was asked to make) are kept, and
  // the per-clip labels fill the rest without stacking on a card.
  const textOverlays = mergeOverlays(normalizeOverlays(raw, total), labelOverlays(clips, raw?.labelTop))
  const name = (typeof raw?.name === 'string' ? raw.name.trim().slice(0, 60) : '') || 'GenAI edit'

  // The LUT library has ~305 entries — far too many to hand a model as a choice
  // — so the edit keeps whatever the project already selects.
  const state = {
    clips,
    textOverlays,
    // Scored to the project's music: the bed goes under the whole cut.
    audioClips: music
      ? await musicBed(project, music, total, raw)
      : Array.isArray(current.audioClips)
        ? current.audioClips
        : [],
    showSubtitles: raw?.showSubtitles !== false,
    subtitlePos: current.subtitlePos ?? { ...SUBTITLE_POS },
    selectedLut: gradesItself(clips) ? null : (current.selectedLut ?? null),
    defaultFont: current.defaultFont ?? null,
    name,
    // The request that made this edit, kept with it so it survives reloads and
    // the editor can show what was asked for.
    prompt: instruction,
  }

  return {
    state,
    summary: typeof raw?.summary === 'string' ? raw.summary : '',
    duration: Math.round(total * 1000) / 1000,
    libraryByName: all.byName,
    model,
  }
}

/**
 * One request, routed by what it asks: a question is answered, a change is
 * applied to the open edit's timeline (unsaved until the operator saves), and a
 * create makes a new saved edit and leaves the open one alone. The result says
 * which: { kind: "answer" | "change" | "create", ... }.
 */
export async function runRequest(project, instruction, opts = {}) {
  const { model = DEFAULT_MODEL(), signal } = opts
  if (isHostedModel(model)) return runHosted(project, instruction, { ...opts, model })
  const intent = enhanceWanted(opts.enhance)
    ? await readIntent(project, instruction, { model, signal, music: locateMusic(project) })
    : { intent: 'change', needsFootage: false }
  if (intent.intent === 'question') return { project, model, kind: 'answer', answered: true, answer: intent.answer }
  // Whether frames are read is the intent read's call, not a checkbox the
  // operator has to understand: it says needsFootage when the cut has to be
  // chosen by what is on screen. `vision` passed in still wins either way, so
  // --vision and --no-vision stay explicit overrides.
  // Frames go to the vision server, which may be someone else's when the text model is not.
  const vision =
    (opts.vision === undefined ? intent.needsFootage === true : opts.vision === true) &&
    !isHostedModel(model, { images: true })
  if (intent.intent === 'create') {
    return {
      kind: 'create',
      vision,
      ...(await createSavedEdit(project, instruction, { ...opts, vision, model, intentRead: true })),
    }
  }
  // editProject plans from the transcript and the current clips only; there is
  // no frame-reading change path yet, so a change says what it ignored rather
  // than pretending it looked (backlog 7.10).
  return {
    kind: 'change',
    ...(await editProject(project, instruction, { ...opts, model, intentRead: true })),
    ...(vision ? { visionSkipped: true } : {}),
  }
}

/**
 * Does the request ask for the speech itself? "Only the bits where I am
 * talking", "cut out the silences", "use the subtitles" all need a transcript
 * to mean anything. Deliberately narrow, like forbidsEdit: a request that
 * merely mentions subtitles as a style ("burn subtitles") is not conditioning
 * the cut on them, so it still plans without one.
 */
export function needsSpeech(instruction) {
  const t = String(instruction || '').toLowerCase()
  return (
    /\b(where|when|only|just)\b[^.]{0,30}\b(i|he|she|we|they|you)\b[^.]{0,20}\b(am |is |are |')?(talk|speak|say)/.test(
      t,
    ) ||
    /\b(only|just)\b[^.]{0,30}\b(talking|speaking|dialogue|speech)\b/.test(t) ||
    /\b(cut|remove|drop)\b[^.]{0,20}\b(silence|silences|quiet|dead air)\b/.test(t) ||
    /\busing (the )?subtitles\b/.test(t)
  )
}

/**
 * How many separate edits the request asks for. The planner makes exactly one
 * saved edit per run, so "create two short reels" has to be said out loud
 * rather than quietly answered with one.
 */
const COUNT_WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 }
export function editsAskedFor(instruction) {
  const t = String(instruction || '').toLowerCase()
  const m =
    /\b(two|three|four|five|six|[2-6])\s+(?:short\s+|separate\s+|different\s+)*(reels?|edits?|clips?|versions?|cuts?)\b/.exec(
      t,
    )
  if (!m) return 1
  // "a reel of three clips" is one edit; only reels/edits/versions are editions.
  return /reels?|edits?|versions?/.test(m[2]) ? (COUNT_WORDS[m[1]] ?? 1) : 1
}

/** The project's sources that carry no transcript, in listSources order. */
export function sourcesWithoutTranscript(project, sources) {
  return sources.filter((s) => !readTranscript(project, s, { maxChars: 1 }))
}

export async function createSavedEdit(
  project,
  instruction,
  {
    model = DEFAULT_MODEL(),
    save = true,
    maxSeconds,
    vision = false,
    library,
    signal,
    enhance,
    intentRead = false,
  } = {},
) {
  if (isHostedModel(model)) {
    return runHosted(project, instruction, { model, mode: 'create', save, maxSeconds, signal })
  }
  // Intent first: a question is answered and nothing is planned or saved.
  if (enhanceWanted(enhance) && !intentRead) {
    const intent = await readIntent(project, instruction, { model, signal, music: locateMusic(project) })
    if (intent.intent === 'question') return { project, model, saved: false, answered: true, answer: intent.answer }
  }
  // Only one edit per run. Asking for two and getting one looks like the second
  // failed, so say it rather than let the operator find out by counting.
  const wanted = editsAskedFor(instruction)

  // A cut conditioned on speech needs a transcript. Without one the planner has
  // no phrases and invents round timestamps that land nowhere near a word: the
  // reel comes back with no subtitles and cuts that sit on engine noise. Ask
  // before planning rather than hand back something plausible and wrong.
  if (needsSpeech(instruction)) {
    const sources = listSources(project)
    const missing = sourcesWithoutTranscript(project, sources)
    if (missing.length) {
      return {
        project,
        model,
        saved: false,
        answered: true,
        needsTranscription: missing,
        answer: `${missing.length === sources.length ? 'No source in this project has' : `${missing.length} of ${sources.length} sources have`} a transcript yet, and this request cuts on what is said. Transcribe ${missing.join(', ')} first? Nothing has been planned or saved.`,
      }
    }
  }

  // Storyboard first: the request is detailed out scene by scene and the planner
  // works from that brief. The edit keeps the request, the storyboard and the
  // brief, so the editor can show what was asked and how it was read.
  const { brief, storyboard } = enhanceWanted(enhance)
    ? await storyboardRequest(project, instruction, { model, signal, music: locateMusic(project) })
    : { brief: instruction, storyboard: null }
  const propose = vision ? proposeStoryEdit : proposeSavedEdit
  // A length asked for in words is a length. `targetSeconds` used to reach the
  // planner as a line of the brief and nothing else, so "a 10 second reel" was
  // a suggestion the model was free to overrun - and did, by double. An explicit
  // maxSeconds (the flag, or GENAI_MAX_SECONDS) still wins over what was read.
  const limit = maxSeconds ?? storyboard?.targetSeconds ?? undefined
  const { state, summary, duration, libraryByName, ...info } = await propose(project, brief, {
    model,
    maxSeconds: limit,
    library,
    signal,
  })
  holdToStoryboard(state, storyboard)
  state.prompt = instruction
  if (storyboard) {
    state.storyboard = storyboard
    state.enhancedPrompt = brief
  }

  // Library clips the edit chose are copied in here, not before: a plan is a
  // preview and must not write to the project. The pool keeps its own footage.
  if (save && libraryByName?.size) bringInLibraryClips(project, state.clips, libraryByName)

  const head = {
    project,
    model,
    duration,
    summary,
    vision,
    storyboard,
    enhancedPrompt: storyboard ? brief : null,
    edit: state,
    ...info,
  }
  if (wanted > 1) {
    head.note = `You asked for ${wanted} edits; one edit is created per request, so this is the first. Ask again for the next one.`
  }
  if (!save) return { ...head, saved: false }

  const result = await saveEdit(project, state, { signal })
  return { ...head, saved: true, name: state.name, ...result }
}

export async function editProject(
  project,
  instruction,
  { model = DEFAULT_MODEL(), apply = true, maxSeconds, library, signal, enhance, intentRead = false } = {},
) {
  if (isHostedModel(model)) {
    return runHosted(project, instruction, { model, mode: 'change', apply, maxSeconds, signal })
  }
  // A question ("why does this look flat?", "no editor change, ...") gets an
  // answer and leaves the timeline exactly as it is.
  if (enhanceWanted(enhance) && !intentRead) {
    const intent = await readIntent(project, instruction, { model, signal, music: locateMusic(project) })
    if (intent.intent === 'question') return { project, model, applied: false, answered: true, answer: intent.answer }
  }
  const { brief, storyboard } = enhanceWanted(enhance)
    ? await storyboardRequest(project, instruction, { model, signal, music: locateMusic(project) })
    : { brief: instruction, storyboard: null }
  const enhancedPrompt = storyboard ? brief : null
  const { clips, summary, previous, libraryByName } = await proposeEdit(project, brief, {
    model,
    maxSeconds,
    library,
    signal,
  })
  if (!apply) return { project, applied: false, model, enhancedPrompt, clips, summary, previous }

  // Applied means written, so this is where the library clips an edit names get
  // copied into the project and the clips are pointed at the copies.
  if (libraryByName?.size) bringInLibraryClips(project, clips, libraryByName)

  // Preserve everything else the editor persists (overlays, audio, LUT, font);
  // only the clips array is the model's to replace.
  const state = { ...readEditor(project), clips }
  const result = await putClips(project, state, { signal })
  return { project, applied: true, model, enhancedPrompt, clips, summary, previous, ...result }
}

// --- Story mode -------------------------------------------------------------
//
// The planner above reads transcripts and works out a structure from words.
// Story mode looks at the footage instead: scenes.js has the vision model index
// what is on screen and when, and this planner cuts against those timestamps —
// so "the part where they put the gloves on" is a second the model actually saw
// rather than an inference from a filename.
//
// Only the everyday grades in .assets/luts/basics are offered as a LUT choice, and only
// the ones installed: ave ships no LUTs.
// The other ~295 are film-stock emulations, and a model picking blind from
// barbie-vs-ektar-vs-portra is guessing, not editing.

const LUTS = [
  ['basics/cinematic.cube', 'warm cinematic contrast'],
  ['basics/warm.cube', 'warm tint'],
  ['basics/cool.cube', 'cool blue tint'],
  ['basics/vibrant.cube', 'punchy saturation'],
  ['basics/vibrant_strong.cube', 'very saturated'],
  ['basics/high_contrast.cube', 'hard contrast'],
  ['basics/matte_film.cube', 'lifted blacks, filmic'],
  ['basics/natural_color.cube', 'subtle, near-ungraded'],
  ['basics/black_white.cube', 'monochrome'],
].filter(([id]) => resolveLut(id))
const LUT_IDS = new Set(LUTS.map(([id]) => id))

const STORY_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    summary: { type: 'string' },
    showSubtitles: { type: 'boolean' },
    lut: { type: 'string' },
    clips: CLIPS_SCHEMA.properties.clips,
    textOverlays: EDIT_SCHEMA.properties.textOverlays,
    labelTop: EDIT_SCHEMA.properties.labelTop,
    musicVolume: EDIT_SCHEMA.properties.musicVolume,
  },
  required: ['name', 'clips', 'summary'],
}

const STORY_SYSTEM = `You are an automated video editor for a project called ave. You
produce a complete, saveable edit — the entry that appears under "Edits" on the
project page.

You have not watched the video. You are given a scene index: what a vision model
saw in the footage, and at what second. The index is your only account of what is
on screen. You are also given durations and transcripts, and one request.

Return JSON: {"name","clips","textOverlays","showSubtitles","lut","summary"}.

Story:
- If the request names a story, or an order of beats, that order is the spine of
  the edit. For each beat, find the source and second where the index shows it,
  and cut there.
- Open on the beat that hooks. For a story that is the first beat named.

clips:
- Every "source" must be one of the source filenames, verbatim.
- inTime and outTime are seconds from the start of that source, outTime > inTime,
  inside [0, duration].
- Anchor each clip to a timestamp that appears in the index. Start a little
  before the action (about a second of lead-in) so the cut does not open
  mid-motion, and end on the beat.
- Cut at the beat, not from the start: hang each clip on the second where the
  action actually happens. A clip that starts at 0 is a mistake unless the index
  shows the beat at 0 — scan the index for the later timestamp that matches the
  beat and cut there instead.
- Vary the clip lengths: let each story beat run as long as it stays
  interesting, and never pad a clip just to match the one before it. When the
  edit is scored to a song, the cut points are moved onto the song's beats
  afterwards, so give each shot a rough hold and let the lengths differ.
- Keep each beat to a few seconds. Never use the same stretch of a source twice.
- The array is the final timeline, in the order it should play. This is what the
  viewer sees, so the order is the story.
- Every clip also carries a "label" — the line shown on screen while that clip
  plays, returned as a field of that clip object. Write it the way a person
  would caption the moment: a few words, warm and specific ("stuck in traffic",
  "first sip"), never a bare generic noun. "City", "Ride", "Coffee" are notes to
  yourself, not something you would put on a friend's screen — name the moment.
  Read end to end, the labels should tell the story the title promises.
- If the request names a target length, the sum of (outTime - inTime) must equal
  it, within a second. Cut beats short rather than dropping one.

textOverlays (may be empty):
- Short on-screen text — a title, a name, a one-line label. Not a transcript.
- inTime and outTime are seconds on the ASSEMBLED timeline (0 = the start of the
  edit, not of a source). Keep them inside the total cut length.
- At most 4, each under 60 characters. A short reel needs 1-3 at most, and the
  per-clip labels already cover most of the text a reel needs.
- When the request asks for a title screen or an opening title, make one here:
  the first overlay, over the opening 1-3 seconds, with wording of your own
  choosing. Do not repeat the title as a per-clip label.
- Each overlay may set "top": where it sits, as % of the frame height from
  the top (about 10 near the top, 34 the default, 80 near the bottom). Two lines
  of one title get different tops (for example 30 and 38) so they do not overlap.

labelTop (optional): where the per-clip labels sit, on the same scale. Set it
when the request says where the labels go ("at the bottom" is about 80).

musicVolume (optional, 0-1): the level of the music bed. 1 when the request says
the music leads or the edit is cut to a song; omit it for a quiet bed under the
footage.

name: a short human title for this edit, 2-5 words, no quotes.

showSubtitles: true to burn the auto subtitles on, unless the request says not to.

lut: the grade for the whole edit, as one id from this list — choose the one that
suits the footage and the mood, do not invent a name:
${LUTS.map(([id, why]) => `  ${id}  (${why})`).join('\n')}
  (or omit it — an edit that reads better ungraded should have no edit-wide grade,
  and omit it when clips carry their own lut filters: the edit-wide grade would
  be applied on top of theirs)

filters (optional, per clip): to treat ONE cut differently from the rest, give
that clip a "filters" array instead of leaning on the edit-wide lut. Each filter
is {"type", ...options}, applied in order, and only to that clip:
  {"type":"lut","lut":"<an id from the list above>"}
      grade just this clip — for a flashback, a memory, a colder or warmer beat.
  {"type":"crop","aspectRatio":"<9:16|4:5|1:1|4:3|16:9>","stretch":false}
      reframe just this clip. stretch false centre-crops to the ratio (default,
      keeps the picture undistorted); true squeezes the frame into it.
Use a per-clip filter only when the request calls for it or the story clearly
wants one beat set apart. Most clips should have no filters, and a clip's lut
should differ from the edit-wide lut only on purpose.

summary: one short sentence describing the edit, for a human to read.`

/**
 * The music bed under a whole edit: the project's music for the cut's length.
 * Quiet by default so it sits under the footage; the model's musicVolume (the
 * request said the music leads) or GENAI_MUSIC_VOLUME lifts it.
 */
async function musicBed(project, music, total, raw) {
  const musicDuration = await probeDuration(path.join(projectDir(project), 'public', music))
  const asked = Number(raw?.musicVolume)
  const env = Number(process.env.GENAI_MUSIC_VOLUME)
  const volume =
    raw?.musicVolume != null && Number.isFinite(asked)
      ? Math.min(Math.max(asked, 0), 1)
      : Number.isFinite(env)
        ? env
        : 0.25
  return [
    {
      id: 'audio-0',
      filename: music,
      startTime: 0,
      duration: Math.round(Math.min(musicDuration ?? total, total) * 1000) / 1000,
      volume,
    },
  ]
}

/**
 * The storyboard's frame-wide decisions, held whatever the planner returned:
 * music that leads plays at full level, and a picture shape the request asked
 * for is on every clip.
 */
export function holdToStoryboard(state, storyboard) {
  if (!storyboard) return state
  if (storyboard.title && storyboard.title !== 'GenAI edit') state.name = storyboard.title.slice(0, 60)
  state.showSubtitles = storyboard.subtitles
  if (storyboard.music === 'leads') for (const a of state.audioClips ?? []) a.volume = 1
  if (storyboard.cropRatio) {
    for (const c of state.clips) {
      const others = (c.filters ?? []).filter((f) => f.type !== 'crop')
      c.filters = [{ type: 'crop', aspectRatio: storyboard.cropRatio, stretch: false }, ...others]
    }
  }
  // The words on screen are the storyboard's: scene n's text and label sit over
  // the nth planned clip (the last clip when the planner made fewer), at the
  // heights the storyboard gave. The planner decides only where the cuts fall.
  const spans = []
  let at = 0
  for (const c of state.clips) {
    const len = c.outTime - c.inTime
    spans.push({ inTime: at, outTime: at + len })
    at += len
  }
  if (!spans.length) return state
  const spanOf = (scene) => spans[Math.min(scene - 1, spans.length - 1)]
  const r3 = (n) => Math.round(n * 1000) / 1000
  const cards = storyboard.onScreenText.map((t, i) => ({
    id: `card-${i}`,
    text: t.text.slice(0, 60),
    inTime: r3(spanOf(t.scene).inTime),
    outTime: r3(spanOf(t.scene).outTime),
    pos: { ...TEXT_POS, top: t.top },
  }))
  const labels = storyboard.scenes.flatMap((s, i) =>
    s.label && i < spans.length
      ? [
          {
            id: `label-${i}`,
            text: s.label.slice(0, 60),
            inTime: r3(spans[i].inTime),
            outTime: r3(spans[i].outTime),
            pos: { ...TEXT_POS, ...(storyboard.labelTop != null ? { top: storyboard.labelTop } : {}) },
          },
        ]
      : [],
  )
  // A label gives way only to text in the same place at the same time.
  const clash = (c, l) => overlaps(c, l) && Math.abs(c.pos.top - l.pos.top) < 8
  state.textOverlays = [...cards, ...labels.filter((l) => !cards.some((c) => clash(c, l)))].map((o, i) => ({
    ...o,
    id: `text-${i}`,
  }))
  return state
}

/**
 * A cut asked for to the beats ends with the song: the music's length caps the
 * edit unless a length was given, so the last cuts never play out in silence.
 */
async function songLength(project, music, instruction) {
  if (!music || !beatSyncRequested(instruction)) return null
  return probeDuration(path.join(projectDir(project), 'public', music))
}

/** Clips that carry their own LUT would be graded twice by an edit-wide one. */
const gradesItself = (clips) => clips.some((c) => (c.filters ?? []).some((f) => f.type === 'lut'))

/**
 * A music bed, if the project has one. audioClips are read by the renderer from
 * the project's public/ directory, so that is where the file has to be: either
 * already sitting there, or named by GENAI_MUSIC_FILE and copied in.
 *
 * Deliberately narrow — .wav and "audio.mp3" are usually a source video's own
 * extracted sound, not a track. Better to find nothing than to score a reel
 * with someone's narration.
 */
export function locateMusic(project) {
  const pub = path.join(projectDir(project), 'public')
  const named = process.env.GENAI_MUSIC_FILE
  if (named) {
    if (!existsSync(named)) throw new Error(`GENAI_MUSIC_FILE not found: ${named}`)
    const filename = path.basename(named)
    if (!existsSync(path.join(pub, filename))) copyFileSync(named, path.join(pub, filename))
    return filename
  }
  // The music the project page shows (ave.json backgroundMusic, "public/<file>").
  const chosen = backgroundMusicOf(project, readAve(project))
  if (chosen) return path.basename(chosen)
  try {
    return readdirSync(pub).find((f) => /\.(mp3|m4a|aac|flac|ogg)$/i.test(f) || /music|bgm|soundtrack/i.test(f)) ?? null
  } catch {
    return null
  }
}

function storyUserMessage({
  project,
  instruction,
  sources,
  durations,
  transcripts,
  current,
  index,
  music,
  aspect,
  showCurrent = true,
}) {
  const lines = [...projectLines(project), ...sourceBlock({ sources, durations, transcripts, project })]
  if (aspect) {
    lines.push(
      '',
      `Framing: clips render as a ${aspect} band in the vertical canvas, so each`,
      `source is centre-cropped to ${aspect}. The stills you were shown were read`,
      `cropped the same way — the centre of the frame is what survives.`,
    )
  }
  lines.push('', ...sceneBlock(index))
  if (showCurrent) {
    lines.push('', 'Current clips:', current.clips.length ? JSON.stringify(current.clips) : '(none)')
  }
  lines.push('', `Music available: ${music ? music : 'none'}`)
  lines.push('', `Request: ${instruction}`)
  return lines.join('\n')
}

/**
 * A whole edit built from the scene index: the vision pass runs first, then the
 * planner cuts against it. Slow (a minute or two of vision) but the cut points
 * are grounded in what was actually on screen.
 */
export async function proposeStoryEdit(
  project,
  instruction,
  { model = DEFAULT_MODEL(), maxSeconds, interval = 4, max = 40, batch = 12, signal } = {},
) {
  // Story mode cuts against the scene index of the project's own footage, so the
  // library stays out of it: offering clips the vision pass never looked at would
  // invite timestamps that were never seen.
  const { sources, durations, current, transcripts } = await gather(project, { library: false })
  const aspect = readAspect(project)
  // Read the footage through the project's framing so the index describes the
  // shot that survives the crop.
  const index = await buildSceneIndex(project, { model, interval, max, batch, signal, aspect })
  const music = locateMusic(project)

  const raw = await chat({
    model,
    messages: [
      { role: 'system', content: STORY_SYSTEM },
      {
        role: 'user',
        content: storyUserMessage({
          project,
          instruction,
          sources,
          durations,
          transcripts,
          current,
          index,
          music,
          aspect,
          showCurrent: false,
        }),
      },
    ],
    schema: STORY_SCHEMA,
    numCtx: 32768,
    signal,
    label: 'Planning the edit',
  })

  let clips = normalize(raw, { sources, durations })
  if (!clips.length) throw new Error('the model produced no usable clips')
  // The edit is scored to the bed placed below, so put the cuts on its beats.
  if (music || beatSyncRequested(instruction)) {
    const rough = clips.reduce((sum, c) => sum + (c.outTime - c.inTime), 0)
    clips = retimeToBeats(clips, { beats: await projectBeats(project, sources, rough), durations })
  }
  clips = capDuration(clips, maxSeconds ?? envMaxSeconds() ?? (await songLength(project, music, instruction)))

  const total = clips.reduce((sum, c) => sum + (c.outTime - c.inTime), 0)
  // The opening card is the operator's title (GENAI_TITLE) when given; a title
  // the request asked for comes back in the model's own textOverlays instead.
  const title = (process.env.GENAI_TITLE || '').trim()
  const handle = (process.env.GENAI_HANDLE || '').trim()
  const card = title ? titleOverlays(title, handle, clips[0].outTime - clips[0].inTime) : []
  // Cards win the space they occupy; the per-clip labels fill the rest, so a
  // title screen and a label never stack.
  const textOverlays = mergeOverlays([...card, ...normalizeOverlays(raw, total)], labelOverlays(clips, raw?.labelTop))
  const name = (typeof raw?.name === 'string' ? raw.name.trim().slice(0, 60) : '') || 'GenAI edit'
  // An omitted lut means ungraded, as the prompt promises; clips that carry
  // their own lut get no edit-wide grade on top.
  const lut = LUT_IDS.has(raw?.lut) && !gradesItself(clips) ? raw.lut : null
  // Music is placed, not chosen: a bed under the whole edit.
  const audioClips = music
    ? await musicBed(project, music, total, raw)
    : Array.isArray(current.audioClips)
      ? current.audioClips
      : []

  const state = {
    clips,
    textOverlays,
    audioClips,
    showSubtitles: raw?.showSubtitles !== false,
    subtitlePos: current.subtitlePos ?? { ...SUBTITLE_POS },
    selectedLut: lut,
    defaultFont: current.defaultFont ?? null,
    name,
    // The request that made this edit, kept with it so it survives reloads and
    // the editor can show what was asked for.
    prompt: instruction,
  }

  return {
    state,
    summary: typeof raw?.summary === 'string' ? raw.summary : '',
    duration: Math.round(total * 1000) / 1000,
    model,
    lut,
    music,
    scenes: index.reduce((n, e) => n + e.scenes.length, 0),
  }
}
