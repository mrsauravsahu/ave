// Storyboard first. Whatever the operator asks for — a reel, a vlog cut, a
// tutorial, in a sentence or a paragraph — is detailed out before any cut is
// planned: one model call turns the request into a storyboard, scene by scene in
// playback order (which source and moment, how long, which look, what text and
// where, how it joins the next), with the framing, the music's role and a target
// length decided, and every gap the request left filled and listed as an
// assumption. The storyboard is checked against the project (real sources, real
// LUT ids) and written out as the brief the planner works from.

import path from 'node:path'
import { chat, progress } from './backend.js'
import { detectBeats } from './beats.js'
import { parseSrt } from './clean.js'
import { phraseLines, phrases } from './sentences.js'
import {
  listSources,
  originalName,
  probeDuration,
  projectDir,
  readAspect,
  readEditor,
  readTranscript,
  sourceDurations,
  subtitleState,
} from './projects.js'
import { listLuts } from '../server/lib/luts.js'
import { accountPromptLines } from '../server/lib/accounts.js'

/** Off with GENAI_ENHANCE=0 (or the CLI's --no-enhance); on otherwise. */
export function enhanceWanted(flag) {
  if (typeof flag === 'boolean') return flag
  return process.env.GENAI_ENHANCE !== '0'
}

// Camera log footage needs its own conversion LUTs: a creative grade made for
// Rec.709 looks flat and wrong on it. Log is rarely tagged in the file, so it
// is read from the name the footage was shot or uploaded under.
const LOG_PROFILES = [
  { label: 'DJI D-Log M', test: /d-?log-?m/i, lut: (id) => id.startsWith('dji/dlogm_') },
  { label: 'Samsung Log', test: /s-?log|samsung.?log/i, lut: (id) => id.startsWith('SamsungLog_') },
]

export function logProfileOf(...names) {
  return LOG_PROFILES.find((p) => names.some((n) => typeof n === 'string' && p.test.test(n))) ?? null
}

/**
 * A LUT's name as a person would say it on screen: the camera prefix and the
 * Rec.709 suffix dropped, title case ("dji/dlogm_kodak_2383.cube" -> "Kodak 2383",
 * "dji/dlogm_to_709.cube" -> "Rec.709").
 */
export function lutDisplayName(id) {
  const stem = path
    .basename(id, '.cube')
    .replace(/^dlogm_|^SamsungLog_to_/i, '')
    .replace(/_Rec709$/i, '')
  if (/^to_?709$/i.test(stem)) return 'Rec.709'
  return stem
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => (/^\d/.test(w) ? w : w[0].toUpperCase() + w.slice(1)))
    .join(' ')
}

/** The LUT choices worth offering: the everyday basics, plus the conversions for any log footage present. */
export function lutChoices(profiles) {
  const all = listLuts().map((l) => ({ ...l, display: lutDisplayName(l.id) }))
  const basics = all.filter((l) => l.id.startsWith('basics/'))
  const log = profiles.flatMap((p) => all.filter((l) => p.lut(l.id)).map((l) => ({ ...l, profile: p.label })))
  return { basics, log }
}

const STORYBOARD_SYSTEM = `You are the producer for ave, an automated video
editor. Before anything is cut, you storyboard the operator's request: you
detail it out into the exact edit it describes, scene by scene, so the editor
who cuts it has nothing left to guess. The request can be anything — a reel, a
vlog, a tutorial, a recap — written casually or in detail.

How to storyboard:
- Read what the request wants the viewer to feel and see, then lay it out as
  scenes in playback order. One scene is one clip on the timeline.
- Keep everything the request asks for. Where it is vague, make the choice a
  good editor would and record it in "assumptions", one short line each. Do not
  pad with titles, effects or transitions it did not ask for.
- Quote any on-screen text exactly as the request writes it, same words and case.
- source: an exact filename from the source list. moment: what the scene shows
  or says, in a few words; for speech, the line being said, from the transcript.
- seconds: how long the scene holds. The scenes add up to "targetSeconds": the
  length the request names; otherwise the music's length when the edit is cut
  to the music; otherwise what the material needs. Give every scene its share,
  so nothing the request lists falls off the end.
- lut: an exact id from the LUT list, or null for the footage as shot. Log
  footage (marked with its profile) takes LUTs for that profile, never basics.
  When scenes carry their own looks, there is no edit-wide grade.
- label: the one line shown while the scene plays, or null. When the request
  names something per scene (a LUT's name, a place, a step), the label is that,
  and a LUT's name on screen is its display name from the list.
- onScreenText: every other piece of text the request wants on screen (a title,
  a hook, a call to action), each with the scene it shows on (1 = the first
  scene) and "top": % of the frame height from the top — about 10 near the
  top, 34 the middle, 80 near the bottom. Lines of one title stack about 8
  apart. Text the request asks for goes here or in a label, never only in the
  assumptions. When the request asks for a title or hook without wording,
  write the wording yourself.
- labelTop: where the labels sit, on the same scale.
- cropRatio: "none" unless the request asks for a picture shape inside the
  project frame ("4:3 in a reel", "square"): then one of 9:16, 4:5, 1:1, 4:3, 16:9.
- music: "none" when the project has no music or the request does not want it;
  "leads" when the music drives the edit (cut to the beats, a montage) and
  plays at full level; "bed" when it sits quietly under the footage.
  cutToBeats: true when cuts land on the beats.
- transition: "cut" unless the request asks for fades or dissolves.
- subtitles: true only when the request wants them or the edit is speech.
- Short-form (a reel, short, TikTok, or 9:16) is SHORT and fast. Unless the
  request names a length, targetSeconds is 15 to 25 and never above 30. Open on
  the strongest moment (the hook), then quick cuts: most scenes 1 to 4 seconds,
  none above 5, about one scene per 3 seconds. Pick only the single best
  moments, never a walkthrough, and when the request says to take cuts from an
  existing edit, pick them from that edit. If the material is long, choose less
  of it; do not stretch the reel. End on the call to action when it names one.
- When the project has music, its beat times are given: use them to size the
  scenes (a scene that lasts one beat, two beats, and so on).
- A scene that carries on-screen text holds long enough to read it: at least
  about 1.5 seconds, more for longer text. When cut to the music, it ends on
  the first beat after that, even if the request says to cut on every beat.

Return only this JSON object, filled in:
{"title": "...", "summary": "...",
 "onScreenText": [{"text": "...", "scene": 1, "top": 34}],
 "labelTop": 80, "cropRatio": "none", "music": "none", "cutToBeats": false,
 "subtitles": false, "targetSeconds": 0,
 "scenes": [{"source": "...", "moment": "...", "seconds": 0, "lut": null,
             "label": null, "transition": "cut"}],
 "assumptions": ["..."]}`

const STORYBOARD_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
    onScreenText: {
      type: 'array',
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, scene: { type: 'number' }, top: { type: 'number' } },
        required: ['text', 'scene', 'top'],
      },
    },
    labelTop: { type: 'number' },
    cropRatio: { type: 'string', enum: ['none', '9:16', '4:5', '1:1', '4:3', '16:9'] },
    music: { type: 'string', enum: ['none', 'bed', 'leads'] },
    cutToBeats: { type: 'boolean' },
    subtitles: { type: 'boolean' },
    targetSeconds: { type: 'number' },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          source: { type: 'string' },
          moment: { type: 'string' },
          seconds: { type: 'number' },
          lut: { type: 'string' },
          label: { type: 'string' },
          transition: { type: 'string', enum: ['cut', 'fade', 'crossfade'] },
        },
        required: ['source', 'seconds'],
      },
    },
    assumptions: { type: 'array', items: { type: 'string' } },
  },
  required: ['title', 'onScreenText', 'cropRatio', 'music', 'scenes'],
}

const CROPS = new Set(['9:16', '4:5', '1:1', '4:3', '16:9'])

/**
 * How long on-screen text must stay up to be read: 1.5s, plus a quarter second
 * a word past five. A model told to "cut on every beat" will otherwise flash a
 * title for a third of a second.
 */
export function readableHold(texts) {
  const words = texts.join(' ').split(/\s+/).filter(Boolean).length
  return Math.max(1.5, 1.5 + (words - 5) * 0.25)
}
const TRANSITIONS = new Set(['fade', 'crossfade'])
const clampTop = (v, fallback) => {
  const n = Number(v)
  return v != null && Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 0), 92) : fallback
}
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/**
 * The model's storyboard, held to this project: scenes on real sources only,
 * looks from the offered LUTs only (anything else becomes "as shot" and is
 * noted), text heights in range.
 */
// A reel is a few quick cuts. Unnamed, it is 20 s; unless the request itself
// names a longer length, never above 30; no single scene past 5 s.
export const SHORT_FORM = { fallback: 20, max: 30, namedMax: 60, scene: 5 }
export function isShortForm(instruction = '', cropRatio = null) {
  return /\b(reels?|shorts?|tiktok|9:16)\b/i.test(instruction) || cropRatio === '9:16'
}
function namedSeconds(instruction = '') {
  const m = /\b(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)\b/i.exec(instruction)
  return m ? Number(m[1]) : null
}

export function checkStoryboard(raw, { sources, lutIds, instruction = '' }) {
  const notes = Array.isArray(raw?.assumptions) ? raw.assumptions.map(str).filter(Boolean) : []
  const scenes = []
  for (const s of Array.isArray(raw?.scenes) ? raw.scenes : []) {
    const source = str(s?.source)
    if (!source || !sources.includes(source)) continue
    let lut = str(s.lut)
    if (lut && !lutIds.has(lut)) {
      notes.push(`"${lut}" is not an available LUT; that scene is left as shot.`)
      lut = null
    }
    const seconds = Number(s.seconds)
    scenes.push({
      source,
      moment: str(s.moment),
      seconds: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 100) / 100 : null,
      lut,
      label: str(s.label),
      transition: TRANSITIONS.has(s.transition) ? s.transition : 'cut',
    })
  }
  let target = Number(raw?.targetSeconds)
  if (isShortForm(instruction, raw?.cropRatio) && scenes.length) {
    const named = namedSeconds(instruction)
    const cap = named ? Math.min(Math.max(named, 5), SHORT_FORM.namedMax) : SHORT_FORM.max
    const want = Math.min(Number.isFinite(target) && target > 0 ? target : SHORT_FORM.fallback, cap)
    const sum = scenes.reduce((a, x) => a + (x.seconds ?? 0), 0)
    if (!(target > 0) || target > cap) notes.push(`A reel is short: held to ${want}s.`)
    target = want
    // Squeeze the scenes into the target, then keep each one quick.
    const k = sum > want ? want / sum : 1
    for (const sc of scenes) {
      if (sc.seconds != null) sc.seconds = Math.round(Math.min(sc.seconds * k, SHORT_FORM.scene) * 100) / 100
    }
  }
  const onScreenText = (Array.isArray(raw?.onScreenText) ? raw.onScreenText : [])
    .map((t) => ({
      text: str(t?.text),
      scene: Math.min(Math.max(Math.round(Number(t?.scene)) || 1, 1), Math.max(scenes.length, 1)),
      top: clampTop(t?.top, 34),
    }))
    .filter((t) => t.text)
  const music = ['bed', 'leads'].includes(raw?.music) ? raw.music : 'none'
  scenes.forEach((scene, i) => {
    const texts = onScreenText.filter((t) => t.scene === i + 1).map((t) => t.text)
    if (!texts.length) return
    const hold = readableHold(texts)
    if (scene.seconds == null || scene.seconds < hold) {
      if (scene.seconds != null)
        notes.push(`Scene ${i + 1} holds ${hold}s, not ${scene.seconds}s, so its text can be read.`)
      scene.seconds = hold
    }
  })
  return {
    title: str(raw?.title) ?? 'GenAI edit',
    summary: str(raw?.summary),
    targetSeconds: Number.isFinite(target) && target > 0 ? Math.round(target * 100) / 100 : null,
    cropRatio: CROPS.has(raw?.cropRatio) ? raw.cropRatio : null,
    labelTop: clampTop(raw?.labelTop, null),
    subtitles: raw?.subtitles === true,
    // Cutting to the beats means the music is in the edit, whatever "music" said.
    music: raw?.cutToBeats === true && music === 'none' ? 'leads' : music,
    cutToBeats: raw?.cutToBeats === true,
    onScreenText,
    scenes,
    assumptions: notes,
  }
}

/** The storyboard written out as the planner's brief: plain sentences, every decision explicit. */
export function briefFrom(board, { music, frame }) {
  const q = (s) => JSON.stringify(s)
  const lines = [`Make an edit named ${q(board.title)}.${board.summary ? ` ${board.summary}` : ''}`]
  if (board.targetSeconds) lines.push(`Total length about ${board.targetSeconds}s; the scenes below add up to it.`)
  if (board.cropRatio) {
    lines.push(
      `Every clip gets a crop filter {"type":"crop","aspectRatio":"${board.cropRatio}"} inside the project's ${frame} frame.`,
    )
  }
  if (music && board.music !== 'none') {
    const parts = [`Music: ${music}`]
    parts.push(board.music === 'leads' ? 'leads the edit at musicVolume 1' : 'a quiet bed under the footage')
    if (board.cutToBeats) parts.push('cut on its beats')
    lines.push(`${parts.join(', ')}.`)
  }
  if (board.scenes.some((s) => s.lut))
    lines.push('No edit-wide LUT: each clip carries its own look, so grades do not stack.')
  if (board.labelTop != null && board.scenes.some((s) => s.label))
    lines.push(`Per-clip labels sit at labelTop ${board.labelTop}.`)
  lines.push(`Subtitles ${board.subtitles ? 'on' : 'off'}.`)
  lines.push('', 'Storyboard, one clip per scene, in this order:')
  board.scenes.forEach((s, i) => {
    const bits = [`${i + 1}. ${s.source}`]
    if (s.moment) bits.push(s.moment)
    if (s.seconds) bits.push(`about ${s.seconds}s`)
    bits.push(s.lut ? `lut filter ${s.lut}` : 'no LUT (as shot)')
    bits.push(s.label ? `label ${q(s.label)}` : 'no label')
    for (const t of board.onScreenText.filter((t) => t.scene === i + 1))
      bits.push(`text overlay ${q(t.text)} at top ${t.top}`)
    if (s.transition !== 'cut') bits.push(`${s.transition} into the next clip`)
    lines.push(`${bits.join('; ')}.`)
  })
  lines.push('Clips move forward through each source without reusing a stretch, unless a scene says otherwise.')
  return lines.join('\n')
}

/**
 * What the model needs to know about this project, as text: frame, sources
 * (camera log read from names, transcript excerpts), music and beats, the
 * current timeline's grades, and the LUTs that suit the footage. Also returns
 * the facts code checks the model against.
 */
export async function projectContext(project, { music = null, transcripts = true, transcriptBudget = 4000 } = {}) {
  const sources = listSources(project)
  const durations = await sourceDurations(project, sources)
  const profiles = []
  const sourceLines = sources.flatMap((s) => {
    const original = originalName(project, s)
    const profile = logProfileOf(s, original)
    if (profile && !profiles.includes(profile)) profiles.push(profile)
    const d = durations[s]
    const transcript = transcripts ? readTranscript(project, s, { maxChars: Infinity }) : null
    const spoken = transcript ? phrases(parseSrt(transcript)) : []
    // Said whether or not the transcript text itself is included: a question
    // ("do I have subtitles?") is answered without the excerpts, and the model
    // cannot report what it was never told.
    const subs = subtitleState(project, s)
    const subsLine =
      subs.state === 'ready'
        ? `  subtitles: yes, ${subs.file} — ${subs.cues} cue(s) covering ${Math.round(subs.start)}s to ${Math.round(subs.end)}s`
        : subs.state === 'empty'
          ? `  subtitles: ${subs.file} exists but has no cues, so nobody speaks in this source`
          : '  subtitles: none transcribed yet'
    return [
      `- ${s}${original && original !== s ? ` [shot as ${original}]` : ''} (${d == null ? 'duration unknown' : `${d}s`})${profile ? ` — ${profile.label} log footage` : ' — not marked as log'}`,
      subsLine,
      ...(spoken.length
        ? ['  what is said (timed phrases):', ...phraseLines(spoken, { budget: transcriptBudget, indent: '    ' })]
        : []),
    ]
  })
  const { basics, log } = lutChoices(profiles)
  const lutIds = new Set([...basics, ...log].map((l) => l.id))
  const musicPath = music ? path.join(projectDir(project), 'public', music) : null
  const musicLength = musicPath ? await probeDuration(musicPath) : null
  const beats = musicPath ? await detectBeats(musicPath) : null
  const frame = readAspect(project) ?? '9:16'

  // The timeline as it stands, so a question about how it looks can be answered.
  const tl = readEditor(project)
  const tlClips = Array.isArray(tl.clips) ? tl.clips : []
  const clipLuts = {}
  for (const c of tlClips)
    for (const f of c.filters ?? []) if (f?.type === 'lut' && f.lut) clipLuts[f.lut] = (clipLuts[f.lut] ?? 0) + 1
  const named = (id) => `${id} ("${lutDisplayName(id)}")`
  const timelineLines = [
    `Current timeline: ${tlClips.length} clip(s)${tlClips.length ? ` from ${[...new Set(tlClips.map((c) => c.source))].join(', ')}` : ''}, ${(tl.textOverlays ?? []).length} text overlay(s).`,
    `Edit-wide LUT (applied over the whole picture, after any clip LUT): ${tl.selectedLut ? named(tl.selectedLut) : 'none'}.`,
    `Clip LUTs: ${
      Object.keys(clipLuts).length
        ? Object.entries(clipLuts)
            .map(([id, n]) => `${named(id)} on ${n} clip(s)`)
            .join('; ')
        : 'none'
    }.`,
    `Subtitles burned into this edit: ${tl.showSubtitles ? 'yes' : 'no'}. Text overlays and burned-in subtitles are different things: an edit with 0 text overlays can still show subtitles.`,
  ]

  // Who the edit is for: what the project's account posts, when it is described.
  const account = accountPromptLines(project)
  const text = [
    ...(account.length ? [...account, ''] : []),
    `Project frame: ${frame}`,
    '',
    'Sources:',
    ...sourceLines,
    '',
    music ? `Project music: ${music}${musicLength ? ` (${musicLength}s)` : ''}` : 'Project music: none',
    ...(beats?.beats?.length
      ? [
          `Music beats: about ${Math.round(beats.bpm ?? 0)} bpm, at ${beats.beats
            .slice(0, 64)
            .map((b) => `${Math.round(b * 100) / 100}s`)
            .join(', ')}`,
        ]
      : []),
    '',
    ...timelineLines,
    '',
    ...(log.length
      ? ['LUTs for the log footage:', ...log.map((l) => `- ${l.id}  (${l.profile}; display name "${l.display}")`), '']
      : []),
    'Everyday LUTs (made for normal Rec.709 footage, not log):',
    ...basics.map((l) => `- ${l.id}  (display name "${l.display}")`),
  ].join('\n')
  return { text, sources, lutIds, frame }
}

/**
 * Storyboard the request for this project and write the planner's brief.
 * Falls back to the request as written if the model returns no usable scene,
 * so storyboarding never blocks an edit.
 */
export async function storyboardRequest(project, instruction, { model, signal, music = null } = {}) {
  const { text, sources, lutIds, frame } = await projectContext(project, { music })
  progress('Storyboarding the request')
  const raw = await chat({
    model,
    messages: [
      { role: 'system', content: STORYBOARD_SYSTEM },
      { role: 'user', content: `${text}\n\nRequest:\n${instruction}` },
    ],
    schema: STORYBOARD_SCHEMA,
    signal,
    label: 'Storyboarding the request',
  })
  const storyboard = checkStoryboard(raw, { sources, lutIds, instruction })
  if (!storyboard.scenes.length) return { brief: instruction, storyboard: null }
  return { brief: briefFrom(storyboard, { music, frame }), storyboard }
}

// --- Intent -----------------------------------------------------------------
//
// Not every message is an edit. "Why does the cinematic LUT not look
// cinematic?" wants an answer, and "no editor change" means exactly that. The
// request is read first; a question is answered from the project's facts and
// nothing is planned, applied or saved.

// Plain words that rule out an edit, whatever the model makes of the rest.
// Narrow on purpose: "don't change the music, make it shorter" is still an edit.
const NO_EDIT = [
  /\b(no|without|don'?t|do not|never)\s+(make\s+)?(any\s+)?(editor|timeline|edits?|editing)\b/i,
  /\b(don'?t|do not|never)\s+(change|touch|modify|edit)\s+(anything|the\s+(timeline|edit|editor|project))\b/i,
  /\bno\s+changes?\b/i,
  /\bjust\s+(answer|explain|tell me)\b/i,
]
export const forbidsEdit = (instruction) => NO_EDIT.some((re) => re.test(instruction))

const INTENT_SYSTEM = `You are ave's video editing assistant. First decide what
the operator wants from this message:
- "question": they ask why, how or what (about their footage, the look, a LUT,
  the timeline, how ave works), want advice, or say not to change anything.
- "change": they want the edit that is open now changed (trim, retime, move
  text, swap a LUT, shorten it, add a title to it...).
- "create": they want a new, separate edit made (a new reel, another
  version, a teaser, "create an edit with..."), leaving the open one as it is.
When unsure between change and create, choose change.

For a question, answer it in "answer": direct, specific to this project, a few
sentences. Name exact files and LUT ids from the context. When something can be
fixed, say what to change (for example which LUT to pick) as advice; do not
claim to have changed anything. For change or create, leave "answer" empty.

How ave grades footage, for your answers:
- A clip's own LUT is applied first, then the edit-wide LUT over the whole
  picture, so two LUTs on one clip stack.
- Everyday LUTs expect normal Rec.709 footage. Log footage (D-Log M, S-Log,
  Samsung Log) is flat and desaturated on purpose; an everyday LUT on it still
  looks flat and washed out. Log footage needs a LUT made for its profile (a
  conversion to Rec.709, or a creative look built on one).
- Footage marked "not marked as log" is treated as normal Rec.709.

Also decide whether the cut depends on what the footage *looks* like, in
"needsFootage". The planner otherwise works from the transcript, the durations
and the filenames, and never sees a frame.
- true when the request picks shots by what is visible: a subject or object on
  screen ("the dog", "the bus", "where I overtake"), the scenery or the light,
  composition, motion, or "the best-looking" anything.
- false when the transcript, the timings or the metadata already decide it:
  anything about what is said, silences, repeated takes, length, order, text,
  subtitles, music, beats, LUTs or the look of the grade.
Looking at the footage costs minutes per source, so say true only when the cut
cannot be chosen without it. For a question, always false: a question is
answered from the context given here, never by looking.

Return only this JSON: {"intent": "question" | "change" | "create", "answer": "...", "needsFootage": true | false}`

const INTENT_SCHEMA = {
  type: 'object',
  properties: {
    intent: { type: 'string', enum: ['question', 'change', 'create'] },
    answer: { type: 'string' },
    needsFootage: { type: 'boolean' },
  },
  required: ['intent', 'answer'],
}

/**
 * What the message wants: { intent: "question", answer }, { intent: "change" }
 * (the open edit) or { intent: "create" } (a new saved edit), plus
 * `needsFootage`: whether the cut has to be chosen by what is on screen, which
 * is what decides whether frames are read. Plain no-edit wording always makes
 * it a question. When the model cannot say, it is a change that needs no
 * footage, as before this step existed.
 */
export async function readIntent(project, instruction, { model, signal, music = null } = {}) {
  const forbid = forbidsEdit(instruction)
  // The cue text comes too, on a budget. It used to be left out to keep the
  // intent prompt small, but a question is usually *about* what was said
  // ("what reels can this make?"), and readIntent answers in one call with no
  // tools to go and look: left out, the agent could only ask the operator to
  // paste the lines back to it.
  const { text } = await projectContext(project, { music, transcripts: true, transcriptBudget: 2500 })
  progress('Reading the request')
  let raw = null
  try {
    raw = await chat({
      model,
      messages: [
        { role: 'system', content: INTENT_SYSTEM },
        {
          role: 'user',
          content: `${text}\n\nMessage:\n${instruction}${forbid ? '\n\n(The operator asked for no changes: this is a question. Answer it.)' : ''}`,
        },
      ],
      schema: INTENT_SCHEMA,
      signal,
      label: 'Reading the request',
    })
  } catch (err) {
    if (!forbid) return { intent: 'change', needsFootage: false }
    throw err
  }
  const answer = typeof raw?.answer === 'string' ? raw.answer.trim() : ''
  if (forbid || raw?.intent === 'question') {
    // A question is answered from the context above, so there is nothing to look at.
    return {
      intent: 'question',
      answer: answer || 'I could not work out an answer to that from this project.',
      needsFootage: false,
    }
  }
  return { intent: raw?.intent === 'create' ? 'create' : 'change', needsFootage: raw?.needsFootage === true }
}
