// Small stand-ins for a project's sources, for the editor preview. A phone cannot
// stream or seek a 50 Mbps 2.7K master; it can a 540p H.264 with a keyframe every
// few frames. Only the preview plays them: every bake and render reads public/.
//
// One is made at a time, niced, and only when asked for. Each lives at
// <project>/.ave/proxy/<size>-<mtime>.mp4: named for the file's version, not its
// name, so a renamed source keeps its proxy and a changed one gets a new one.

import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { logger, since } from './log.js'
import { projectPath } from './pipeline.js'

const log = logger('proxies')
const run = promisify(execFile)

/** The short side of a proxy, px. Smaller sources keep their size. */
const SHORT_SIDE = 540
/** Frames between keyframes: how far a seek may have to decode. */
const GOP = 12
const VERSION = 1
const VIDEO_RE = /\.(mp4|mov|avi|mkv|webm)$/i

const proxyDir = (project) => path.join(projectPath(project), '.ave', 'proxy')
const sourceFile = (project, file) => path.join(projectPath(project), 'public', file)

function sources(project) {
  const dir = path.join(projectPath(project), 'public')
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => VIDEO_RE.test(f))
        .sort()
    : []
}

function proxyFor(project, file) {
  const st = statSync(sourceFile(project, file))
  return path.join(proxyDir(project), `v${VERSION}_${st.size}-${Math.round(st.mtimeMs)}.mp4`)
}

// Waiting and running work, oldest first, across projects. Ready proxies are read
// off the disk, so a restart forgets only what had not been made yet.
const queue = []
let current = null // { project, file, out, progress, proc, stopped }
const failures = new Map() // out -> message

/** The arguments that make a proxy. Exported for testing. */
export function proxyArgs(input, out) {
  const s = SHORT_SIDE
  return [
    '-y',
    '-v',
    'error',
    '-progress',
    'pipe:1',
    '-nostats',
    '-i',
    input,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-vf',
    `scale=w='if(gt(iw,ih),-2,min(iw,${s}))':h='if(gt(iw,ih),min(ih,${s}),-2)',scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1`,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '26',
    '-maxrate',
    '3M',
    '-bufsize',
    '6M',
    '-pix_fmt',
    'yuv420p',
    '-g',
    String(GOP),
    '-bf',
    '0',
    // Every frame keeps its own time, so a cut set on a proxy is the same cut on the source.
    '-fps_mode',
    'passthrough',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    out,
  ]
}

async function probe(input) {
  const { stdout } = await run('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height:stream_side_data=rotation:format=duration',
    '-of',
    'json',
    input,
  ])
  const info = JSON.parse(stdout)
  const v = info.streams?.[0] ?? {}
  const turn = Number(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0)
  const turned = Math.abs(turn) % 180 === 90
  return {
    width: turned ? v.height : v.width,
    height: turned ? v.width : v.height,
    duration: Number(info.format?.duration) || 0,
  }
}

async function make(job) {
  const input = sourceFile(job.project, job.file)
  const part = path.join(path.dirname(job.out), `.part-${path.basename(job.out)}`)
  const t0 = performance.now()
  mkdirSync(path.dirname(job.out), { recursive: true })
  try {
    const { width, height, duration } = await probe(input)
    if (job.stopped) return
    log.info({ project: job.project, source: job.file }, `${job.project}: making a proxy of ${job.file}`)
    await new Promise((resolve, reject) => {
      const proc = spawn('nice', ['-n', '15', 'ffmpeg', ...proxyArgs(input, part)], {
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      job.proc = proc
      let err = ''
      proc.stderr.on('data', (d) => {
        err = (err + d).slice(-2000)
      })
      proc.stdout.on('data', (d) => {
        const us = Number(/out_time_us=(\d+)/.exec(d.toString().split('progress=').at(-2) ?? '')?.[1])
        if (duration && us) job.progress = Math.min(0.99, us / 1e6 / duration)
      })
      proc.on('error', reject)
      proc.on('close', (code) =>
        code === 0 ? resolve() : reject(new Error(err.trim() || `ffmpeg exited with ${code}`)),
      )
    })
    // The source's own size: the editor measures crops in its pixels, not the proxy's.
    writeFileSync(`${job.out}.json`, JSON.stringify({ width, height }))
    renameSync(part, job.out)
    log.info(
      { project: job.project, source: job.file, ms: since(t0) },
      `${job.project}: proxy of ${job.file} made in ${since(t0)}ms`,
    )
  } catch (e) {
    rmSync(part, { force: true })
    if (job.stopped) return
    failures.set(job.out, e.message)
    log.error({ project: job.project, source: job.file, err: e.message }, `${job.project}: proxy of ${job.file} failed`)
  }
}

async function drain() {
  if (current) return
  while ((current = queue.shift() ?? null)) await make(current)
}

/**
 * Every source with where its proxy is: none, queued, running, ready or failed.
 * `version` changes with the source, so a device can tell if its copy is current.
 */
export function listProxies(project) {
  return sources(project).map((file) => {
    const out = proxyFor(project, file)
    return { file, version: path.basename(out, '.mp4'), ...stateOf(project, out) }
  })
}

function stateOf(project, out) {
  if (existsSync(out)) {
    let size = {}
    try {
      size = JSON.parse(readFileSync(`${out}.json`, 'utf8'))
    } catch {
      /* the editor falls back to the video's own size */
    }
    return { state: 'ready', bytes: statSync(out).size, ...size }
  }
  if (current?.out === out && current.project === project && !current.stopped)
    return { state: 'running', progress: current.progress }
  if (queue.some((j) => j.out === out)) return { state: 'queued' }
  if (failures.has(out)) return { state: 'failed', error: failures.get(out) }
  return { state: 'none' }
}

function enqueue(project, file) {
  const out = proxyFor(project, file)
  failures.delete(out)
  queue.push({ project, file, out, progress: 0, proc: null, stopped: false })
}

/** Queue a proxy for every source that has none. Safe to ask twice. */
export function startProxies(project) {
  for (const { file, state } of listProxies(project)) {
    if (state === 'none' || state === 'failed') enqueue(project, file)
  }
  drain()
  return listProxies(project)
}

/** Queue one source's proxy, if it has none. */
export function startProxy(project, file) {
  const state = stateOf(project, proxyFor(project, file)).state
  if (state !== 'none' && state !== 'failed') return
  enqueue(project, file)
  drain()
}

/** Drop the project's waiting proxies and stop the one being made. Finished ones stay. */
export function stopProxies(project) {
  for (let i = queue.length - 1; i >= 0; i--) if (queue[i].project === project) queue.splice(i, 1)
  if (current?.project === project) {
    current.stopped = true
    current.proc?.kill('SIGTERM')
  }
  return listProxies(project)
}

/** The proxy to play for a source, or null when there is none. */
export function readyProxy(project, file) {
  if (!sources(project).includes(file)) return null
  const out = proxyFor(project, file)
  return existsSync(out) ? out : null
}
