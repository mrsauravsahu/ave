import { spawn } from 'child_process'
import {
  appendFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'fs'
import { tmpdir } from 'os'
import { readFile } from 'fs/promises'
import { parseSrt } from './srt.js'
import path from 'path'
import { readAve, updateAve } from './ave-project.js'
import { meltFontEnv } from './fonts.js'
import { audioCleanOf, cleanRenderAudio } from './audio-clean.js'
import { consumerArgs, RENDER_QUALITIES, renderQualityOf } from './render-quality.js'
import { logger, since } from './log.js'

const log = logger('pipeline')

// Paths relative to the repo root (two levels up from src/server/)
const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..')
// AVE_PROJECTS_DIR moves the projects, as it does for ave-project.js; the two must agree.
export const PROJECTS_DIR = process.env.AVE_PROJECTS_DIR
  ? path.resolve(process.env.AVE_PROJECTS_DIR)
  : path.join(REPO_ROOT, 'projects')
const TEMPLATES_DIR = path.join(REPO_ROOT, '.assets', 'templates')
const PROJECT_TASKS = path.join(REPO_ROOT, 'src', 'project-tasks', 'bin', 'project-tasks')
// Python helper scripts live alongside the server, in src/server/scripts/.
const SCRIPTS_DIR = path.resolve(import.meta.dirname, '..', 'scripts')

// In-memory map of projectName → running process (so we can detect if busy)
const running = new Map()
// Callbacks waiting for a project to become idle
const idleWaiters = new Map() // projectName -> resolve[]

function notifyIdle(projectName) {
  const waiters = idleWaiters.get(projectName) ?? []
  idleWaiters.delete(projectName)
  for (const resolve of waiters) resolve()
}

export function projectPath(projectName) {
  return path.join(PROJECTS_DIR, projectName)
}

export function logPath(projectName) {
  return path.join(projectPath(projectName), 'pipeline.log')
}

export function isRunning(projectName) {
  return running.has(projectName)
}

/** Every project with a stage or render running now, for the background reel queue. */
export function runningProjects() {
  return [...running.keys()]
}

/**
 * What is running for a project ("project" setup, "subtitles", "render", ...),
 * or null. The UI needs it to tell a render apart from setup: `busy` alone made
 * a new project's config stage look like a render in progress.
 */
export function runningTask(projectName) {
  return running.get(projectName)?.task ?? null
}

export function getRunningRenderId(projectName) {
  const entry = running.get(projectName)
  return entry?.renderId ?? null
}

export function killStage(projectName) {
  const entry = running.get(projectName)
  const proc = entry?.proc ?? entry // backward compat with runStage which stores proc directly
  if (!proc) return
  try {
    process.kill(-proc.pid, 'SIGKILL')
  } catch {
    proc.kill('SIGKILL')
  }
}

/**
 * Run a project task (src/project-tasks) asynchronously.
 * Resolves when the process exits (with exit code).
 * stdout/stderr are appended to pipeline.log inside the project dir.
 */
export function runStage({ projectName, task, inputFiles = [], template = 'default', extraArgs = [], env = {} }) {
  return new Promise((resolve, reject) => {
    if (running.has(projectName)) {
      return reject(new Error('A pipeline stage is already running for this project'))
    }

    const projDir = projectPath(projectName)
    if (!existsSync(projDir)) {
      mkdirSync(projDir, { recursive: true })
    }

    const logStream = createWriteStream(logPath(projectName), { flags: 'a' })
    const timestamp = new Date().toISOString()
    logStream.write(`\n=== [${timestamp}] task: ${task} ===\n`)

    const args = [
      PROJECT_TASKS,
      task,
      projDir,
      ...(task === 'project' ? ['--template', path.join(TEMPLATES_DIR, template)] : []),
      ...extraArgs,
      '--',
      ...inputFiles,
    ]

    const fullCmd = `node ${args.join(' ')}`
    logStream.write(`=== command: ${fullCmd}\n`)
    log.info({ project: projectName, task, cmd: fullCmd }, `${projectName}: stage ${task} started`)
    const t0 = performance.now()

    // `env` reaches the scripts the task starts (AVE_SUBTITLE_RANGES for a ranged retry).
    const proc = spawn(process.execPath, args, { cwd: REPO_ROOT, detached: true, env: { ...process.env, ...env } })
    running.set(projectName, { proc, task })

    proc.stdout.on('data', (d) => logStream.write(d))
    proc.stderr.on('data', (d) => logStream.write(d))

    proc.on('close', (code) => {
      running.delete(projectName)
      notifyIdle(projectName)
      logStream.write(`\n=== exited with code ${code} ===\n`)
      logStream.end()
      const ms = since(t0)
      if (code === 0)
        log.info({ project: projectName, task, code, ms }, `${projectName}: stage ${task} finished in ${ms}ms`)
      else
        log.error(
          { project: projectName, task, code, ms },
          `${projectName}: stage ${task} failed with code ${code} after ${ms}ms (see pipeline.log)`,
        )
      resolve(code)
    })

    proc.on('error', (err) => {
      running.delete(projectName)
      notifyIdle(projectName)
      logStream.write(`\n=== process error: ${err.message} ===\n`)
      logStream.end()
      log.error(
        { project: projectName, task, err: err.message },
        `${projectName}: stage ${task} could not run: ${err.message}`,
      )
      reject(err)
    })
  })
}

const VIDEO_RE = /\.(mp4|mov|avi|mkv|webm)$/i

/** Every video in the project's public/ directory, in whatever order they are listed. */
function publicVideos(projDir) {
  try {
    return readdirSync(path.join(projDir, 'public')).filter((f) => VIDEO_RE.test(f))
  } catch {
    return []
  }
}

/**
 * The order the UI shows and the renderer uses: inputOrder first, then any file
 * it does not name (dropped in by hand, or added by a stage). inputOrder used to
 * live in config.json, which the config task rewrote on every render, so it was
 * clobbered before it could reach the output.
 */
export function orderedVideos(projDir, ave) {
  const available = publicVideos(projDir)
  const ordered = (ave?.inputOrder ?? []).filter((n) => available.includes(n))
  const known = new Set(ordered)
  return [...ordered, ...available.filter((n) => !known.has(n))]
}

/**
 * Run melt over the project's config.mlt (built by the editor render route).
 * Each render gets its own log file and output file keyed by renderId (Date.now()).
 * Returns the renderId so callers can track it. melt is the only renderer:
 * Remotion was retired (docs/plans/deprecate-remotion.md).
 */
export function runRender(
  projectName,
  { meltExtraArgs = [], editId = null, quality = 'standard', background = false } = {},
) {
  return new Promise((resolve, reject) => {
    if (running.has(projectName)) {
      return reject(new Error('A pipeline stage is already running for this project'))
    }

    const projDir = projectPath(projectName)
    const renderId = String(Date.now())

    // Ensure logs/ and out/ dirs exist
    const logsDir = path.join(projDir, 'logs')
    if (!existsSync(logsDir)) mkdirSync(logsDir, { recursive: true })
    const outDir = path.join(projDir, 'out')
    if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true })

    const renderLogPath = path.join(logsDir, `render-${renderId}.txt`)
    const outputFile = path.join('out', `render-${renderId}.mp4`)
    const logStream = createWriteStream(renderLogPath)
    logStream.on('error', () => {}) // a failed log write must not take the server down
    const timestamp = new Date().toISOString()

    // The project's audio-cleanup preset, read once so the record and the pass
    // that follows melt agree even if the setting changes mid-render.
    const audioClean = existsSync(projDir) ? audioCleanOf(readAve(projectName).settings?.audioClean) : 'off'

    // The render record lives in ave.json alongside the edit it came from; the
    // log keeps being the prose record, as well as the tie-breaker below.
    if (existsSync(projDir)) {
      updateAve(projectName, (ave) => {
        ave.renders = [
          { id: renderId, timestamp: Number(renderId), status: 'running', editId, quality, audioClean },
          ...(ave.renders ?? []),
        ]
        return ave
      })
    }

    const bin = 'melt'
    // The command-line consumer replaces config.mlt's, so the quality goes here.
    const renderArgs = ['config.mlt', ...meltExtraArgs, '-consumer', `avformat:${outputFile}`, ...consumerArgs(quality)]
    logStream.write(`=== [${timestamp}] task: render (id: ${renderId}) ===\n`)
    logStream.write(`=== command: ${bin} ${renderArgs.join(' ')} (cwd: ${projDir})\n`)

    // Fonts from fonts/ are not installed, so melt is pointed at them when the
    // edit uses one.
    let env = process.env
    try {
      env = meltFontEnv(readFileSync(path.join(projDir, 'config.mlt'), 'utf-8')) ?? env
    } catch {}
    // A background render (a ready reel) runs at low priority, so the editor and
    // the API stay quick while it works.
    const proc = background
      ? spawn('nice', ['-n', '15', bin, ...renderArgs], { cwd: projDir, detached: true, env })
      : spawn(bin, renderArgs, { cwd: projDir, detached: true, env })
    running.set(projectName, { proc, renderId, task: 'render' })
    const t0 = performance.now()
    log.info(
      { project: projectName, renderId, quality, editId, cmd: `${bin} ${renderArgs.join(' ')}` },
      `${projectName}: render ${renderId} started (${path.basename(bin)}, ${quality})`,
    )

    proc.stdout.on('data', (d) => logStream.write(d))
    proc.stderr.on('data', (d) => logStream.write(d))

    // error and close can both fire (a spawn that never starts reports both),
    // and a second write after end() would emit on the log stream. Finish once.
    let finished = false
    const finish = (status, line) => {
      if (finished) return
      finished = true
      logStream.write(`\n${line}\n`)
      logStream.end()
      if (existsSync(projDir)) {
        updateAve(projectName, (ave) => {
          const record = (ave.renders ?? []).find((r) => r.id === renderId)
          if (record) record.status = status
          return ave
        })
      }
    }

    proc.on('close', async (code) => {
      // Audio cleanup is a second pass over the finished file. The project stays
      // "running" through it, so the next queued render does not start early. A
      // failure keeps the render, uncleaned, and says so in the log and record.
      let audioCleanError = null
      if (code === 0 && audioClean !== 'off') {
        const ab = RENDER_QUALITIES[renderQualityOf(quality)].ab ?? '192k'
        try {
          await cleanRenderAudio(path.join(projDir, outputFile), audioClean, { audioBitrate: ab, logStream })
        } catch (e) {
          audioCleanError = e.message
          logStream.write(`\n=== ${e.message}; the render keeps its original audio ===\n`)
          log.error(
            { project: projectName, renderId, err: e.message },
            `${projectName}: render ${renderId} audio clean failed: ${e.message}`,
          )
        }
      }
      running.delete(projectName)
      notifyIdle(projectName)
      if (audioCleanError && existsSync(projDir)) {
        updateAve(projectName, (ave) => {
          const record = (ave.renders ?? []).find((r) => r.id === renderId)
          if (record) record.audioCleanError = audioCleanError
          return ave
        })
      }
      const ms = since(t0)
      if (code === 0)
        log.info(
          { project: projectName, renderId, code, ms, output: outputFile },
          `${projectName}: render ${renderId} finished in ${ms}ms -> ${outputFile}`,
        )
      else
        log.error(
          { project: projectName, renderId, code, ms, logFile: path.relative(projDir, renderLogPath) },
          `${projectName}: render ${renderId} failed with code ${code} after ${ms}ms (see logs/render-${renderId}.txt)`,
        )
      finish(
        code === 0 ? 'completed' : 'failed',
        code === 0 ? '=== render finished ===' : `=== render failed with code ${code} ===`,
      )
    })

    proc.on('error', (err) => {
      running.delete(projectName)
      notifyIdle(projectName)
      log.error(
        { project: projectName, renderId, err: err.message },
        `${projectName}: render ${renderId} could not start: ${err.message}`,
      )
      finish('failed', `=== render failed: ${err.message} ===`)
    })

    // Fire-and-forget: resolve immediately with the renderId
    resolve(renderId)
  })
}

/**
 * One entry per render of a project: the records kept in ave.json (which is
 * where the edit a render came from is recorded) plus older renders that exist
 * only as a log. The log still has the last word whenever a record still claims
 * to be running — that is how a render cut short by a crash reads as failed.
 */
export function listRenders(projectName) {
  const projDir = projectPath(projectName)
  const logsDir = path.join(projDir, 'logs')
  const outDir = path.join(projDir, 'out')
  const runningRenderId = getRunningRenderId(projectName)

  const records = new Map(
    (existsSync(projDir) ? (readAve(projectName).renders ?? []) : []).map((r) => [String(r.id), r]),
  )
  const logIds = existsSync(logsDir)
    ? readdirSync(logsDir)
        .filter((f) => /^render-\d+\.txt$/.test(f))
        .map((f) => f.slice('render-'.length, -'.txt'.length))
    : []
  const ids = [...new Set([...records.keys(), ...logIds])]

  return ids
    .map((id) => {
      const record = records.get(id)
      let status = record?.status ?? null
      if (runningRenderId === id) status = 'running'
      else if (status === null || status === 'running') status = statusFromLog(logsDir, id)
      return {
        id,
        timestamp: record?.timestamp ?? Number(id),
        status,
        editId: record?.editId ?? null,
        quality: record?.quality ?? 'standard',
        audioClean: record?.audioClean ?? 'off',
        audioCleanError: record?.audioCleanError ?? null,
        hasOutput: existsSync(path.join(outDir, `render-${id}.mp4`)),
        hasAudioCentered: existsSync(path.join(outDir, `render-${id}.audio-centered.mp4`)),
        hasMixed: existsSync(path.join(outDir, `render-${id}.mixed.mp4`)),
        hasLeftCentered: existsSync(path.join(outDir, `render-${id}.left-centered.mp4`)),
        hasRightCentered: existsSync(path.join(outDir, `render-${id}.right-centered.mp4`)),
        hasBothCentered: existsSync(path.join(outDir, `render-${id}.both-centered.mp4`)),
      }
    })
    .sort((a, b) => b.timestamp - a.timestamp)
}

/** What the prose log says happened, for renders with no record or a stale one. */
function statusFromLog(logsDir, id) {
  const file = path.join(logsDir, `render-${id}.txt`)
  if (!existsSync(file)) return 'failed'
  const content = readFileSync(file, 'utf-8')
  if (content.includes('=== render finished ===')) return 'completed'
  // "=== render failed", or neither marker with nothing running: interrupted.
  return 'failed'
}

/**
 * Say why a render never finished, once at server start.
 *
 * A render runs as a child of this process, so a dev-server restart kills it
 * mid-way: the log then holds only the header, the record in ave.json still
 * says "running", and the UI can only show a bare "failed" with no reason. At
 * start no render is tracked in memory yet, so any record still "running" is
 * one whose process died with the server it was started from.
 *
 * A log that already says the render finished is left alone — the record is
 * just stale, and listRenders reads completion from the log.
 */
export function flagInterruptedRenders() {
  let names = []
  try {
    names = readdirSync(PROJECTS_DIR, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
  } catch {
    return 0
  }

  let flagged = 0
  for (const name of names) {
    const pending = (readAve(name).renders ?? []).filter((r) => r.status === 'running')
    if (!pending.length) continue

    const interrupted = pending.filter((r) => {
      const file = path.join(projectPath(name), 'logs', `render-${r.id}.txt`)
      const content = existsSync(file) ? readFileSync(file, 'utf-8') : ''
      if (content.includes('=== render finished ===')) return false
      if (!content.includes('=== render failed')) {
        try {
          mkdirSync(path.dirname(file), { recursive: true })
          appendFileSync(file, '\n=== render interrupted: the API server restarted while this render was running ===\n')
        } catch {
          // The record still gets failed below; the log is only where the reason goes.
        }
      }
      return true
    })
    if (!interrupted.length) continue

    updateAve(name, (ave) => {
      const ids = new Set(interrupted.map((r) => String(r.id)))
      for (const r of ave.renders ?? []) {
        if (ids.has(String(r.id))) r.status = 'failed'
      }
      return ave
    })
    for (const r of interrupted)
      log.warn(
        { project: name, renderId: String(r.id) },
        `${name}: render ${r.id} was interrupted by a server restart, marked failed`,
      )
    flagged += interrupted.length
  }
  return flagged
}

/**
 * Read the last N lines of the project's pipeline.log.
 */
export async function getLog(projectName, lines = 50) {
  const lp = logPath(projectName)
  if (!existsSync(lp)) return ''
  const content = await readFile(lp, 'utf8')
  return content.split('\n').slice(-lines).join('\n')
}

/**
 * Detect platform and return the right generate-subtitles script.
 */
function subtitlesScript() {
  const darwin = path.join(SCRIPTS_DIR, 'generate-subtitles.darwin.py')
  const generic = path.join(SCRIPTS_DIR, 'generate-subtitles.py')
  return process.platform === 'darwin' && existsSync(darwin) ? darwin : generic
}

/**
 * Spawn a command, pipe stdout/stderr to logStream, resolve with exit code.
 */
function spawnLogged(bin, args, opts, logStream) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, opts)
    proc.stdout?.on('data', (d) => logStream.write(d))
    proc.stderr?.on('data', (d) => logStream.write(d))
    proc.on('close', resolve)
    proc.on('error', reject)
  })
}

/**
 * Hear one part of a source again (seconds of the file) and return its words. The
 * transcript beside the source is not touched: the editor keeps the result in the
 * edit, on a subtitle row of its own. Holds the project's one-task slot, as a stage does.
 */
export async function subtitlePart(projectName, file, start, end) {
  if (running.has(projectName)) throw new Error(`Busy (${runningTask(projectName)}), try again when it finishes`)
  const pub = path.join(projectPath(projectName), 'public')
  const logStream = createWriteStream(logPath(projectName), { flags: 'a' })
  logStream.write(
    `\n=== [${new Date().toISOString()}] task: subtitles, ${file} ${start.toFixed(3)}-${end.toFixed(3)} ===\n`,
  )
  running.set(projectName, { proc: null, task: 'subtitles' })
  const dir = mkdtempSync(path.join(tmpdir(), 'ave-part-'))
  const track = (bin, args, opts = {}) =>
    new Promise((resolve, reject) => {
      const proc = spawn(bin, args, { ...opts, detached: true })
      running.set(projectName, { proc, task: 'subtitles' })
      proc.stdout.on('data', (d) => logStream.write(d))
      proc.stderr.on('data', (d) => logStream.write(d))
      proc.on('error', reject)
      proc.on('close', (code) =>
        code === 0 ? resolve() : reject(new Error("Transcribing failed; the project's log says why")),
      )
    })
  try {
    // The speech extract an earlier run left beside the source, else a new one.
    let wav = path.join(pub, file.replace(/\.[^.]+$/, '.wav'))
    if (!existsSync(wav)) {
      wav = path.join(dir, 'speech.wav')
      await track('ffmpeg', ['-v', 'error', '-y', '-i', path.join(pub, file), '-vn', '-ac', '1', '-ar', '16000', wav])
    }
    await track('python3', [subtitlesScript(), wav, path.join(dir, 'part.json')], {
      env: { ...process.env, AVE_SUBTITLE_PART: `${start.toFixed(3)}-${end.toFixed(3)}` },
    })
    return parseSrt(path.join(dir, 'part.subtitle.srt'))
  } finally {
    running.delete(projectName)
    notifyIdle(projectName)
    logStream.end()
    rmSync(dir, { recursive: true, force: true })
  }
}
