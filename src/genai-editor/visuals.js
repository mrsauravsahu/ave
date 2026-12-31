// Turns a source's transcript into motion graphics. The model picks the moments
// (skills/hyperframes/SKILL.md), the templates here draw them, HyperFrames
// renders them as a see-through overlay and ffmpeg lays that over the footage.
//
// The model never writes HTML: a local model gets a short list of scenes right
// far more often than a whole composition.

import { execFile } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { findSrt } from './clean.js'
import { listSources, probeDuration, projectDir } from './projects.js'
import { loadWords, phrases } from './sentences.js'

const run = promisify(execFile)

const HYPERFRAMES = 'hyperframes@0.10.84'
const FPS = 30
const MIN_HOLD = 2
const DEFAULT_SECONDS = 60

const SCHEMA = {
  type: 'object',
  properties: {
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['title', 'keyword', 'list', 'stat'] },
          from: { type: 'number' },
          to: { type: 'number' },
          text: { type: 'string' },
          detail: { type: 'string' },
          value: { type: 'string' },
          items: { type: 'array', items: { type: 'string' } },
        },
        required: ['type', 'from', 'to', 'text'],
      },
    },
  },
  required: ['scenes'],
}

const clean = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

/** The model's scenes as timed ones: unknown types, bad line numbers and overlaps are dropped. */
export function checkScenes(raw, lines, limit) {
  const scenes = []
  for (const s of Array.isArray(raw) ? raw : []) {
    const first = lines[s?.from - 1]
    const last = lines[s?.to - 1]
    if (!first || !last || s.to < s.from) continue
    const scene = {
      type: s.type,
      start: first.start,
      end: Math.min(limit, Math.max(last.end, first.start + MIN_HOLD)),
      text: clean(s.text, 40),
      detail: clean(s.detail, 60),
      value: clean(s.value, 16),
      items: (Array.isArray(s.items) ? s.items : [])
        .map((i) => clean(i, 28))
        .filter(Boolean)
        .slice(0, 4),
    }
    if (!SCHEMA.properties.scenes.items.properties.type.enum.includes(scene.type) || !scene.text) continue
    if (scene.type === 'list' && scene.items.length < 2) continue
    if (scene.type === 'stat' && !scene.value) continue
    scenes.push(scene)
  }
  scenes.sort((a, b) => a.start - b.start)
  // One graphic at a time: each makes way for the next.
  scenes.forEach((s, i) => {
    if (scenes[i + 1]) s.end = Math.min(s.end, scenes[i + 1].start)
  })
  return scenes.filter((s) => s.end - s.start >= 1)
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = (text) => text.replace(/[&<>"']/g, (c) => ESCAPES[c])

const BODY = {
  title: (s) => `<h1>${esc(s.text)}</h1>${s.detail ? `<p>${esc(s.detail)}</p>` : ''}`,
  keyword: (s) => `<h2>${esc(s.text)}</h2>`,
  list: (s) => `<h3>${esc(s.text)}</h3><ul>${s.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`,
  stat: (s) => `<strong>${esc(s.value)}</strong><p>${esc(s.text)}</p>`,
}

/** A HyperFrames composition of the scenes, see-through everywhere else. */
export function composition(scenes, { width, height, duration }) {
  const unit = Math.min(width, height) / 100
  const clips = scenes.map(
    (s, i) => `      <div id="s${i}" class="clip scene ${s.type}" data-start="${s.start}"
        data-duration="${(s.end - s.start).toFixed(3)}" data-track-index="0">
        <div class="card" style="--out: ${(s.end - s.start - 0.3).toFixed(3)}s">${BODY[s.type](s)}</div>
      </div>`,
  )
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: transparent; }
      #root { position: relative; width: 100%; height: 100%; font-family: sans-serif; color: #fff; }
      /* Graphics keep to the upper part: the subtitles have the lower one. */
      .scene { position: absolute; inset: 0; display: flex; justify-content: center; align-items: flex-start;
        padding: ${12 * unit}px ${6 * unit}px 0; text-align: center; }
      .card { max-width: 100%; padding: ${3 * unit}px ${5 * unit}px; border-radius: ${2 * unit}px;
        background: rgba(12, 12, 16, 0.72); overflow-wrap: anywhere;
        animation: enter 0.4s ease-out both, leave 0.3s ease-in var(--out) forwards; }
      @keyframes enter { from { opacity: 0; transform: translateY(40px); } }
      @keyframes leave { to { opacity: 0; transform: translateY(-20px); } }
      li { animation: enter 0.3s ease-out both; }
      li:nth-child(2) { animation-delay: 0.25s; }
      li:nth-child(3) { animation-delay: 0.5s; }
      li:nth-child(4) { animation-delay: 0.75s; }
      h1 { font-size: ${8 * unit}px; }
      h2 { font-size: ${10 * unit}px; color: #ffd34d; text-transform: uppercase; }
      h3 { font-size: ${5.5 * unit}px; margin-bottom: ${2 * unit}px; color: #ffd34d; }
      p { font-size: ${4 * unit}px; margin-top: ${unit}px; opacity: 0.85; }
      ul { list-style: none; text-align: left; font-size: ${4.8 * unit}px; line-height: 1.5; }
      strong { display: block; font-size: ${14 * unit}px; line-height: 1; color: #ffd34d; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${duration}" data-width="${width}"
      data-height="${height}">
${clips.join('\n')}
    </div>
  </body>
</html>
`
}

/** The overlay's size: the footage's shape as it plays, 1080 on the short side. */
async function frameSize(file) {
  const { stdout } = await run('ffprobe', [
    ...['-v', 'error', '-select_streams', 'v:0', '-of', 'json'],
    ...['-show_entries', 'stream=width,height:stream_side_data=rotation', file],
  ])
  const stream = JSON.parse(stdout).streams?.[0]
  if (!stream) throw new Error(`no video stream in ${path.basename(file)}`)
  const rotation = stream.side_data_list?.find((d) => d.rotation != null)?.rotation ?? 0
  const sideways = Math.abs(rotation) % 180 === 90
  const [w, h] = sideways ? [stream.height, stream.width] : [stream.width, stream.height]
  const even = (n) => Math.round(n / 2) * 2
  const scale = 1080 / Math.min(w, h)
  return { width: even(w * scale), height: even(h * scale) }
}

/** Draw the scenes over `video` into `dir`: overlay.mov (see-through) and preview.mp4. */
export async function renderScenes(video, dir, scenes, duration) {
  const size = await frameSize(video)
  const compDir = path.join(dir, 'composition')
  mkdirSync(compDir, { recursive: true })
  writeFileSync(path.join(compDir, 'index.html'), composition(scenes, { ...size, duration }))

  const overlay = path.join(dir, 'overlay.mov')
  const preview = path.join(dir, 'preview.mp4')
  const env = { ...process.env, HYPERFRAMES_NO_TELEMETRY: '1', HYPERFRAMES_SKIP_SKILLS: '1' }
  const big = { env, maxBuffer: 64 * 1024 * 1024 }

  console.error('[progress] Rendering the visuals with HyperFrames')
  const args = ['-y', HYPERFRAMES, 'render', compDir, '--format', 'mov', '--fps', String(FPS), '-o', overlay]
  await run('npx', args, big)

  console.error('[progress] Laying them over the footage')
  await run(
    'ffmpeg',
    [
      ...['-y', '-v', 'error', '-i', video, '-i', overlay, '-filter_complex'],
      `[0:v]scale=${size.width}:${size.height},setsar=1[bg];[bg][1:v]overlay=eof_action=pass,format=yuv420p[v]`,
      ...['-map', '[v]', '-map', '0:a?', '-t', String(duration), '-c:v', 'libx264', '-crf', '18', '-c:a', 'aac'],
      preview,
    ],
    big,
  )
  return { overlay, preview }
}

function skill() {
  const raw = readFileSync(path.resolve(import.meta.dirname, 'skills', 'hyperframes', 'SKILL.md'), 'utf-8')
  return raw.replace(/^---\n[\s\S]*?\n---\n*/, '')
}

async function askModel(request) {
  const { chat } = await import('./backend.js')
  return chat(request)
}

/**
 * One source's transcript -> scenes -> overlay and preview, under the project's
 * .ave/visuals/. `plan` stops at the scenes.
 */
export async function makeVisuals(project, { source, instruction, model, maxSeconds, plan, ask = askModel } = {}) {
  const video = source ?? listSources(project).find((s) => findSrt(project, s))
  if (!video || !findSrt(project, video)) {
    throw new Error(`${video ?? `project "${project}"`} has no transcript yet: generate subtitles first`)
  }
  const file = path.join(projectDir(project), 'public', video)
  const duration = await probeDuration(file)
  const limit = Math.min(maxSeconds > 0 ? maxSeconds : DEFAULT_SECONDS, duration ?? Infinity)
  const lines = phrases(loadWords(project, video), { maxSeconds: 6 }).filter((l) => l.start < limit)
  if (!lines.length) throw new Error(`the transcript of ${video} says nothing in the first ${limit} s`)

  const transcript = lines
    .map((l, i) => `${i + 1} [${l.start.toFixed(1)} - ${l.end.toFixed(1)}] ${l.text}`)
    .join('\n')
  const request = instruction ? `Request: ${instruction}\n\n` : ''
  const reply = await ask({
    model,
    schema: SCHEMA,
    label: 'Picking moments for visuals',
    messages: [
      { role: 'system', content: skill() },
      { role: 'user', content: `${request}Transcript of ${video}:\n${transcript}` },
    ],
  })
  const scenes = checkScenes(reply.scenes, lines, limit)
  if (!scenes.length) throw new Error('the model picked no usable scene: run it again, or say what you want shown')

  const dir = path.join(projectDir(project), '.ave', 'visuals', video.replace(/\.[^.]+$/, ''))
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'scenes.json'), JSON.stringify(scenes, null, 2) + '\n')
  const output = plan ? {} : await renderScenes(file, dir, scenes, limit)
  return { project, source: video, model, seconds: limit, scenes, dir, ...output }
}
