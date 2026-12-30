// What is in the picture, per library clip: one primary category, maybe a
// secondary, and a one-line description, read by the vision model off the clip's
// poster and, when the poster is not enough, a second still from further in.
//
// Separate from the clip *type* (src/server/pipeline/stages/classify.py: talking / ride /
// mixed from audio and motion), which decides what ingest runs on a clip. This
// describes the picture, so the library can be filtered by it and the GenAI
// planner can find footage outside a project.
//
// Stored with the clip, as `categories.json` in its dir, so it travels with the
// clip when the clip is moved into a project or a sticky.

import { execFile } from 'child_process'
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { promisify } from 'util'
import { masterOf } from './clip-edits.js'
import { logger, since } from './log.js'
import { getPoster } from './posters.js'

const execFileP = promisify(execFile)
const log = logger('categories')

export const SIDECAR = 'categories.json'

// The planner's scene tags (src/genai-editor/scenes.js TAGS), so a clip's
// category and a scene's tag mean the same thing, plus two the library needs and
// the scene pass does not: a person talking to the camera is most of the owner's
// footage and is what a main track is cut from, and a screen recording is a
// picture-in-picture layer, never b-roll. "other" stays last.
//
// Spelled out rather than imported: scenes.js loads the OpenAI SDK, which a
// server that never categorises (the phone) may not have installed. The unit
// test holds the two lists together.
export const SCENE_TAGS = ['gloves', 'ride', 'coffee', 'food', 'scenery', 'people', 'other']
export const CATEGORIES = [...SCENE_TAGS.filter((t) => t !== 'other'), 'talking-head', 'screen', 'other']

const DEFINITIONS = {
  gloves: 'hands putting on, wearing, or taking off gloves',
  ride: 'motion: riding, driving, traffic, a road, action on the move',
  coffee: 'a cup, a cafe, drinking or making coffee',
  food: 'eating, a plate, a meal (but not coffee)',
  scenery: 'a landscape, sky, or view with no one in it',
  people: 'a person or people are the subject and none of the above fits',
  'talking-head': 'one person facing the camera, talking to it (a vlog, a selfie video)',
  screen: 'a screen recording or screenshot: an app, a desktop, a phone UI, code',
  other: 'none of the above',
}

// Words a model uses for a category that is not its exact name.
const ALIASES = {
  talking: 'talking-head',
  'talking head': 'talking-head',
  talking_head: 'talking-head',
  talkinghead: 'talking-head',
  vlog: 'talking-head',
  selfie: 'talking-head',
  'screen recording': 'screen',
  'screen-recording': 'screen',
  screencast: 'screen',
  screenshot: 'screen',
  riding: 'ride',
  driving: 'ride',
  road: 'ride',
  landscape: 'scenery',
  person: 'people',
  cafe: 'coffee',
  meal: 'food',
}

/** A category name as a model wrote it, mapped onto the set, or null. */
export function normalizeCategory(value) {
  if (typeof value !== 'string') return null
  const v = value.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!v) return null
  if (CATEGORIES.includes(v)) return v
  if (ALIASES[v]) return ALIASES[v]
  const dashed = v.replace(/[ _]/g, '-')
  if (CATEGORIES.includes(dashed)) return dashed
  return null
}

/** 0..1 from a number, a percentage, or a word. Null when it says nothing. */
export function normalizeConfidence(value) {
  if (typeof value === 'string') {
    const w = value.trim().toLowerCase()
    if (w === 'high') return 0.9
    if (w === 'medium') return 0.6
    if (w === 'low') return 0.3
    value = Number(w.replace(/%$/, ''))
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  if (value > 1 && value <= 100) value /= 100
  return Math.min(1, Math.max(0, value))
}

/**
 * The model's reply as a category record, or null when it named nothing usable.
 * An unknown primary is not guessed into a category: it becomes "other" with a
 * low confidence, which is exactly what asks for a second look.
 */
export function parseCategoryAnswer(raw) {
  if (!raw || typeof raw !== 'object') return null
  const named = normalizeCategory(raw.primary ?? raw.category)
  let confidence = normalizeConfidence(raw.confidence)
  if (!named && raw.primary == null && raw.category == null) return null
  const primary = named ?? 'other'
  if (!named) confidence = Math.min(confidence ?? 0.2, 0.2)
  let secondary = normalizeCategory(raw.secondary)
  if (secondary === primary || secondary === 'other') secondary = null
  const description =
    typeof raw.description === 'string' ? raw.description.replace(/\s+/g, ' ').trim().slice(0, 160) : ''
  return { primary, secondary, confidence: confidence ?? 0.5, description }
}

// Below this the first answer is a guess.
export const MIN_CONFIDENCE = 0.6
// Luma (0-255) of a still that is black or nearly so: a lens cap, a fade-in, a
// pocket. Above HIGH it is blown out or fading from white.
const DARK_LUMA = 28
const BRIGHT_LUMA = 235
// Mean of the edge map (0-255). A sharp frame of anything sits well above this;
// a blurred, fogged or flat frame (a wall, a sky, a lens in motion) below it.
const FLAT_EDGES = 4
// The poster is the clip's opening frame (posters.js seeks to 0.1s). On a short
// clip that is most of the clip; on a long one it is whatever the camera saw
// while it was being switched on and pointed.
const LONG_CLIP_S = 90

/**
 * Whether the poster's answer needs a second still, and why. Pure, so it is
 * tested without a model or ffmpeg. `stats` is { luma, edges } of the poster
 * (null when it could not be measured); `duration` in seconds.
 */
export function needsSecondStill({ answer, stats, duration }) {
  const reasons = []
  if (!answer) reasons.push('no usable answer')
  else {
    if (answer.primary === 'other') reasons.push('answered "other"')
    if (answer.confidence < MIN_CONFIDENCE) reasons.push(`low confidence (${answer.confidence})`)
  }
  if (stats) {
    if (stats.luma < DARK_LUMA) reasons.push(`poster is dark (luma ${stats.luma})`)
    else if (stats.luma > BRIGHT_LUMA) reasons.push(`poster is blown out (luma ${stats.luma})`)
    if (stats.edges < FLAT_EDGES) reasons.push(`poster is blurred or flat (edges ${stats.edges})`)
  }
  if (Number.isFinite(duration) && duration >= LONG_CLIP_S)
    reasons.push(`poster is the first frame of a ${Math.round(duration)}s clip`)
  return { needed: reasons.length > 0, reasons }
}

/** Where to take the second still: 40% in, away from the run-up and the end. */
export function secondStillAt(duration) {
  if (!Number.isFinite(duration) || duration <= 0) return 1
  return Math.round(duration * 0.4 * 10) / 10
}

// --- reading the sidecar -----------------------------------------------------

export function readCategories(dir) {
  try {
    return JSON.parse(readFileSync(path.join(dir, SIDECAR), 'utf-8'))
  } catch {
    return null
  }
}

/** What a list or a tile needs: the category without the provenance. */
export function categorySummary(dir) {
  const c = readCategories(dir)
  if (!c?.primary) return null
  return { primary: c.primary, secondary: c.secondary ?? null, description: c.description ?? '' }
}

/** Whether a clip matches a category filter (primary or secondary). */
export function matchesCategory(summary, category) {
  if (!category) return true
  if (category === 'none') return !summary
  return summary?.primary === category || summary?.secondary === category
}

function writeCategories(dir, record) {
  const file = path.join(dir, SIDECAR)
  writeFileSync(`${file}.tmp`, JSON.stringify(record, null, 2) + '\n', 'utf-8')
  renameSync(`${file}.tmp`, file)
}

// --- pixels ------------------------------------------------------------------

const NICE = ['-n', '15']

async function ffprobeDuration(file) {
  try {
    const { stdout } = await execFileP('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=nw=1:nk=1',
      file,
    ])
    const d = Number(stdout.trim())
    return Number.isFinite(d) ? d : null
  } catch {
    return null
  }
}

/** Mean of one signalstats key over a single image. */
async function meanOf(image, filter) {
  const { stderr } = await execFileP('nice', [
    ...NICE,
    'ffmpeg',
    '-v',
    'info',
    '-i',
    image,
    '-vf',
    `${filter},signalstats,metadata=print:key=lavfi.signalstats.YAVG`,
    '-f',
    'null',
    '-',
  ])
  const m = /lavfi\.signalstats\.YAVG=([\d.]+)/.exec(stderr)
  return m ? Math.round(Number(m[1]) * 10) / 10 : null
}

/** { luma, edges } of a still, or null when ffmpeg cannot read it. */
export async function stillStats(image) {
  try {
    const luma = await meanOf(image, 'format=yuv420p')
    const edges = await meanOf(image, 'edgedetect=low=0.08:high=0.2,format=yuv420p')
    if (luma == null || edges == null) return null
    return { luma, edges }
  } catch {
    return null
  }
}

/** One still at `t` seconds, input-seeked so a 16 GB master is never decoded. */
async function grabStill(file, t, out) {
  await execFileP('nice', [
    ...NICE,
    'ffmpeg',
    '-v',
    'error',
    '-y',
    '-ss',
    String(t),
    '-i',
    file,
    '-frames:v',
    '1',
    '-vf',
    'scale=448:-2',
    '-q:v',
    '4',
    out,
  ])
  if (!existsSync(out)) throw new Error(`no frame at ${t}s`)
  return out
}

// --- the model ---------------------------------------------------------------

const SCHEMA = {
  type: 'object',
  properties: {
    primary: { type: 'string' },
    secondary: { type: 'string' },
    confidence: { type: 'number' },
    description: { type: 'string' },
  },
  required: ['primary', 'confidence', 'description'],
}

const SYSTEM = `You categorise a video clip from still frames taken from it.

Pick the primary category, and a secondary one only if a second clearly applies,
from exactly this list:
${CATEGORIES.map((c) => `- ${c}: ${DEFINITIONS[c]}`).join('\n')}

"confidence" is 0 to 1: how sure you are the primary category is right for the
whole clip, not just this frame. A black, blurred or half-exposed frame means low
confidence. "description" is one short line (under 15 words) on what the clip shows.

Return {"primary":"...","secondary":"...","confidence":0.0,"description":"..."}.
Leave "secondary" as "" when there is none.`

export const visionModel = () =>
  process.env.AVE_VISION_MODEL || process.env.AVE_GENAI_MODEL || process.env.GENAI_MODEL || 'qwen3.8:27b-mlx'

// Imported on first use: backend.js pulls in the OpenAI SDK, which a server that
// never categorises (the phone) has no reason to load.
let chatFn = null
async function ask({ stills, duration, signal }) {
  if (!chatFn) chatFn = (await import('../../genai-editor/backend.js')).chat
  const lines = stills.map((s, i) => `Still ${i + 1}: at ${s.t}s${s.kind === 'poster' ? " (the clip's opening)" : ''}`)
  const raw = await chatFn({
    model: visionModel(),
    messages: [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `Clip length: ${duration == null ? 'unknown' : `${Math.round(duration)}s`}\n${lines.join('\n')}`,
        images: stills.map((s) => readFileSync(s.file).toString('base64')),
      },
    ],
    schema: SCHEMA,
    temperature: 0.1,
    signal,
    label: 'Categorising a clip',
  })
  return parseCategoryAnswer(raw)
}

/**
 * Categorise one clip dir and write its sidecar. Returns the record. Throws when
 * the clip has no video or the model cannot be reached; the caller logs it.
 */
export async function categoriseClip(dir, { signal } = {}) {
  const t0 = performance.now()
  const id = path.basename(dir)
  const master = masterOf(dir)
  if (!master) throw new Error('no media in the clip dir')
  const proxy = path.join(dir, 'proxy.mp4')
  const seekable = existsSync(proxy) ? proxy : master
  const duration = await ffprobeDuration(seekable)

  const poster = await getPoster(master)
  const stats = await stillStats(poster)
  const stills = [{ kind: 'poster', t: 0.1, file: poster, stats }]

  const first = await ask({ stills, duration, signal })
  const decision = needsSecondStill({ answer: first, stats, duration })
  let answer = first
  let second = null
  if (decision.needed) {
    const scratch = mkdtempSync(path.join(tmpdir(), 'ave-category-'))
    try {
      const t = secondStillAt(duration)
      const file = await grabStill(seekable, t, path.join(scratch, 'still.jpg'))
      stills.push({
        kind: 'second',
        t,
        file,
        stats: await stillStats(file),
        from: seekable === proxy ? 'proxy' : 'master',
      })
      second = await ask({ stills, duration, signal })
      if (second) answer = second
    } finally {
      rmSync(scratch, { recursive: true, force: true })
    }
  }
  if (!answer) throw new Error('the model gave no usable category')

  const record = {
    ...answer,
    stills: stills.map(({ file, ...s }) => s),
    secondStill: stills.length > 1,
    secondStillReasons: decision.needed ? decision.reasons : [],
    // What the poster alone said, kept when a second still was asked for, so a
    // changed answer can be seen.
    firstAnswer: stills.length > 1 ? first : null,
    duration: duration == null ? null : Math.round(duration * 10) / 10,
    model: visionModel(),
    at: new Date().toISOString(),
    ms: since(t0),
  }
  writeCategories(dir, record)
  const changed =
    record.firstAnswer && record.firstAnswer.primary !== record.primary
      ? ` (poster said ${record.firstAnswer.primary})`
      : ''
  log.info(
    {
      clip: id,
      primary: record.primary,
      secondary: record.secondary,
      confidence: record.confidence,
      secondStill: record.secondStill,
    },
    `${id}: ${record.primary}${record.secondary ? `/${record.secondary}` : ''} ${record.confidence}${record.secondStill ? `, second still: ${decision.reasons.join('; ')}` : ''}${changed} in ${record.ms}ms`,
  )
  return record
}
